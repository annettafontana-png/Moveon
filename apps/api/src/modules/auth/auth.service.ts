import { BadRequestException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Pool } from 'pg';
import { createHash, randomInt, timingSafeEqual } from 'crypto';
import { PG_POOL } from '../../db/db.module';
import { signJwt } from './jwt';
import { SMS_PROVIDER, SmsProvider } from './sms.provider';

const OTP_TTL_MIN = 5;
const MAX_ATTEMPTS = 5;
const MAX_REQUESTS_PER_HOUR = 5;
const PHONE_RE = /^\+?[1-9]\d{9,14}$/;

const hash = (phone: string, code: string) => createHash('sha256').update(`${phone}:${code}`).digest('hex');

@Injectable()
export class AuthService {
  constructor(@Inject(PG_POOL) private pool: Pool, @Inject(SMS_PROVIDER) private sms: SmsProvider) {}

  async requestOtp(phone: string) {
    if (!PHONE_RE.test(phone)) throw new BadRequestException('Invalid phone number');
    const { rows } = await this.pool.query(
      `SELECT count(*)::int AS n FROM otp_codes WHERE phone=$1 AND created_at > now() - interval '1 hour'`, [phone]);
    if (rows[0].n >= MAX_REQUESTS_PER_HOUR) throw new HttpException('Too many OTP requests. Try later.', HttpStatus.TOO_MANY_REQUESTS);

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.pool.query(
      `INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES ($1,$2, now() + ($3 || ' minutes')::interval)`,
      [phone, hash(phone, code), String(OTP_TTL_MIN)],
    );
    await this.sms.send(phone, `Your MoveOn code is ${code}. Valid for ${OTP_TTL_MIN} minutes. Do not share it.`);
    return { sent: true, expiresInMinutes: OTP_TTL_MIN };
  }

  async verifyOtp(phone: string, code: string) {
    const { rows } = await this.pool.query(
      `SELECT id, code_hash, attempts FROM otp_codes
        WHERE phone=$1 AND consumed=FALSE AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1`, [phone]);
    const otp = rows[0];
    if (!otp) throw new UnauthorizedException('Code expired or not requested');
    if (otp.attempts >= MAX_ATTEMPTS) throw new UnauthorizedException('Too many attempts. Request a new code.');

    const ok = (() => {
      const a = Buffer.from(otp.code_hash); const b = Buffer.from(hash(phone, code ?? ''));
      return a.length === b.length && timingSafeEqual(a, b);
    })();
    if (!ok) {
      await this.pool.query(`UPDATE otp_codes SET attempts = attempts + 1 WHERE id=$1`, [otp.id]);
      throw new UnauthorizedException('Incorrect code');
    }
    await this.pool.query(`UPDATE otp_codes SET consumed=TRUE WHERE id=$1`, [otp.id]);

    // Upsert user; every user starts as PASSENGER. Other roles require verification.
    const u = await this.pool.query(
      `INSERT INTO users (phone) VALUES ($1) ON CONFLICT (phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING id`, [phone]);
    const userId: string = u.rows[0].id;
    await this.pool.query(
      `INSERT INTO user_roles (user_id, role, status, granted_at) VALUES ($1,'PASSENGER','VERIFIED', now()) ON CONFLICT DO NOTHING`, [userId]);

    // Only VERIFIED roles are placed in the token.
    const r = await this.pool.query(`SELECT role FROM user_roles WHERE user_id=$1 AND status='VERIFIED'`, [userId]);
    const roles = r.rows.map((x) => x.role as string);
    return { token: signJwt(userId, roles), userId, roles };
  }
}

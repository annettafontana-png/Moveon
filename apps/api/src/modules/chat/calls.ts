import { ConflictException, Controller, Inject, Injectable, NotImplementedException, Param, Post, UseGuards } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../db/db.module';
import { BookingAccessService } from '../realtime/booking-access.service';
import { JwtAuthGuard, CurrentUser } from '../auth/guards';
import { JwtPayload } from '../auth/jwt';

/** Implement with a telephony provider that supports number masking (proxy numbers). Real numbers are never returned. */
export interface CallProvider {
  createMaskedSession(p: { bookingId: string; callerPhone: string; calleePhone: string; ttlMinutes: number }): Promise<{ proxyNumber: string; expiresAt: Date }>;
}
export const CALL_PROVIDER = 'CALL_PROVIDER';

export class NotConfiguredCallProvider implements CallProvider {
  async createMaskedSession(): Promise<never> { throw new NotImplementedException('Masked calling is not configured yet. Use in-app chat.'); }
}

@Injectable()
export class CallsService {
  constructor(@Inject(PG_POOL) private pool: Pool, @Inject(CALL_PROVIDER) private provider: CallProvider, private access: BookingAccessService) {}

  async session(userId: string, bookingId: string) {
    const a = await this.access.resolve(userId, bookingId);
    if (a.bookingStatus !== 'CONFIRMED' || a.paymentStatus !== 'SUCCESS') throw new ConflictException('Calling is available for confirmed, paid bookings');
    const t = +new Date(a.departsAt);
    if (Date.now() < t - 2 * 3600e3 || Date.now() > t + 6 * 3600e3) throw new ConflictException('Calling opens 2 hours before departure');
    const callee = a.role === 'PASSENGER' ? a.ownerId : a.passengerId;
    const p = await this.pool.query(`SELECT id, phone FROM users WHERE id = ANY($1)`, [[userId, callee]]);
    const phone = (id: string) => p.rows.find((r) => r.id === id)?.phone as string;
    const s = await this.provider.createMaskedSession({ bookingId, callerPhone: phone(userId), calleePhone: phone(callee), ttlMinutes: 120 });
    return { proxyNumber: s.proxyNumber, expiresAt: s.expiresAt };
  }
}

@Controller('calls')
@UseGuards(JwtAuthGuard)
export class CallsController {
  constructor(private calls: CallsService) {}
  @Post(':bookingId/session') session(@CurrentUser() u: JwtPayload, @Param('bookingId') id: string) { return this.calls.session(u.sub, id); }
}

import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../db/db.module';
import { REALTIME_BUS, RealtimeBus } from '../realtime/bus';
import { BookingAccessService } from '../realtime/booking-access.service';
import { SafetyService } from '../safety/safety.service';
import { sseFromBus } from '../tracking/tracking.service';

const MAX_PER_MINUTE = 20;
const COMPLETED_GRACE_HOURS = 24;

@Injectable()
export class ChatService {
  constructor(
    @Inject(PG_POOL) private pool: Pool,
    @Inject(REALTIME_BUS) private bus: RealtimeBus,
    private access: BookingAccessService,
    private safety: SafetyService,
  ) {}

  /** Chat is booking-scoped: only the passenger and the publisher/operator, and only while the booking is relevant. */
  private async open(userId: string, bookingId: string) {
    const a = await this.access.resolve(userId, bookingId);
    const ok =
      ['REQUESTED', 'CONFIRMED'].includes(a.bookingStatus) ||
      (a.bookingStatus === 'COMPLETED' && a.completedAt && Date.now() - +new Date(a.completedAt) < COMPLETED_GRACE_HOURS * 3600e3);
    if (!ok) throw new ConflictException('This conversation is closed');
    return a;
  }

  async list(userId: string, bookingId: string, afterId?: number) {
    await this.access.resolve(userId, bookingId); // read access stays after close (for disputes)
    const { rows } = await this.pool.query(
      `SELECT id, sender_id, body, created_at FROM chat_messages WHERE booking_id=$1 AND id > $2 ORDER BY id ASC LIMIT 200`, [bookingId, afterId ?? 0]);
    return rows.map((r) => ({ id: Number(r.id), mine: r.sender_id === userId, body: r.body, at: r.created_at }));
  }

  async send(userId: string, bookingId: string, body: string) {
    const text = typeof body === 'string' ? body.trim() : '';
    if (text.length < 1 || text.length > 1000) throw new BadRequestException('Message must be 1-1000 characters');
    const a = await this.open(userId, bookingId);
    const other = a.role === 'PASSENGER' ? a.ownerId : a.passengerId;

    const blocked = await this.pool.query(
      `SELECT 1 FROM user_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)`, [userId, other]);
    if (blocked.rowCount) throw new ForbiddenException('You cannot message this user');
    const rate = await this.pool.query(`SELECT count(*)::int AS n FROM chat_messages WHERE sender_id=$1 AND created_at > now() - interval '1 minute'`, [userId]);
    if (rate.rows[0].n >= MAX_PER_MINUTE) throw new HttpException('You are sending messages too fast', HttpStatus.TOO_MANY_REQUESTS);

    const m = await this.pool.query(`INSERT INTO chat_messages (booking_id, sender_id, body) VALUES ($1,$2,$3) RETURNING id, created_at`, [bookingId, userId, text]);
    const msg = { id: Number(m.rows[0].id), senderId: userId, body: text, at: m.rows[0].created_at };
    await this.bus.publish(`chat:${bookingId}`, { type: 'message', ...msg });
    // Generic notification (no message text in push payloads), de-duplicated per 5 minutes.
    await this.pool.query(
      `INSERT INTO notifications (user_id, kind, title, body)
       SELECT $1,'CHAT','New message','You have a new message about your journey.'
        WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE user_id=$1 AND kind='CHAT' AND read_at IS NULL AND created_at > now() - interval '5 minutes')`, [other]);
    return { id: msg.id, at: msg.at };
  }

  async stream(userId: string, bookingId: string) {
    await this.access.resolve(userId, bookingId);
    return sseFromBus(this.bus, `chat:${bookingId}`);
  }

  /** Report a message: feeds the same investigation workflow as other reports. */
  async reportMessage(userId: string, bookingId: string, messageId: number) {
    const a = await this.access.resolve(userId, bookingId);
    const m = await this.pool.query(`SELECT sender_id, body FROM chat_messages WHERE id=$1 AND booking_id=$2`, [messageId, bookingId]);
    if (!m.rows[0]) throw new NotFoundException('Message not found');
    if (m.rows[0].sender_id === userId) throw new BadRequestException('You cannot report your own message');
    return this.safety.report(userId, {
      subjectUserId: m.rows[0].sender_id, kind: 'HARASSMENT',
      details: `Reported chat message #${messageId} on booking ${a.bookingId}: "${String(m.rows[0].body).slice(0, 200)}"`,
    });
  }
}

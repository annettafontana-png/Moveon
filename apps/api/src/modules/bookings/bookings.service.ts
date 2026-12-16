import { Inject, Injectable, BadRequestException } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../db/db.module';
import { withTransaction } from '../../db/tx';
import { PlatformFeesService } from '../platform-fees/platform-fees.service';
import { SeatInventoryService } from '../seat-inventory/seat-inventory.service';
import { CashbackService } from '../cashback/cashback.service';
import { RefundsService } from '../refunds/refunds.service';
import { WalletService } from '../wallet/wallet.service';

const STALE_UNPAID_MINUTES = Number(process.env.STALE_UNPAID_MINUTES ?? 15);

/**
 * Booking, payment, trip and settlement statuses are SEPARATE.
 * - markPaymentSuccess  : only touches payment_status (+ seat BOOKED). Does NOT complete the trip.
 * - completeBooking     : verified completion -> fee, earnings ledger, settlement, cashback.
 * - cancelBooking       : releases seats, restores reserved cashback, starts a refund if paid, no fee charged.
 */
@Injectable()
export class BookingsService {
  constructor(
    @Inject(PG_POOL) private pool: Pool,
    private fees: PlatformFeesService,
    private seats: SeatInventoryService,
    private cashback: CashbackService,
    private refunds: RefundsService,
    private wallet: WalletService,
  ) {}

  async markPaymentSuccess(bookingId: string, gatewayPaymentId: string) {
    return withTransaction(this.pool, async (c) => {
      const { rows } = await c.query(`SELECT payment_status, booking_status FROM bookings WHERE id=$1 FOR UPDATE`, [bookingId]);
      if (!rows[0]) throw new BadRequestException('Booking not found');
      if (rows[0].payment_status === 'SUCCESS') return { idempotent: true }; // duplicate webhook
      if (rows[0].booking_status === 'CANCELLED') throw new BadRequestException('Booking was cancelled; payment needs refund review');
      // Only the single PENDING attempt is updated (older attempts are FAILED and untouched).
      await c.query(`UPDATE payments SET status='SUCCESS', gateway_payment_id=$2 WHERE booking_id=$1 AND status='PENDING'`, [bookingId, gatewayPaymentId]);
      await c.query(`UPDATE bookings SET payment_status='SUCCESS', booking_status='CONFIRMED' WHERE id=$1`, [bookingId]);
      await this.seats.confirmSeats(c, bookingId);
      const { rows: bk } = await c.query(`SELECT payable FROM bookings WHERE id=$1`, [bookingId]);
      await c.query(
        `INSERT INTO ledger_entries (ledger, entry_type, amount, booking_id, reference, idempotency_key)
         VALUES ('PAYMENT_COLLECTION','CREDIT',$1,$2,'payment-success',$3)`,
        [bk[0].payable, bookingId, `pay-${gatewayPaymentId}`],
      );
      return { idempotent: false };
    });
  }

  /** Publisher/operator confirms completion (trip OTP / end-trip). Backend then verifies. */
  async completeBooking(bookingId: string) {
    return withTransaction(this.pool, async (c) => {
      const { rows } = await c.query(
        `SELECT b.*, l.operator_id, l.publisher_id, l.city_id, v.vehicle_type
           FROM bookings b JOIN listings l ON l.id=b.listing_id
           LEFT JOIN vehicles v ON v.id=l.vehicle_id
          WHERE b.id=$1 FOR UPDATE OF b`,
        [bookingId],
      );
      const b = rows[0];
      if (!b) throw new BadRequestException('Booking not found');
      if (b.payment_status !== 'SUCCESS') throw new BadRequestException('Payment not successful');
      if (b.booking_status === 'COMPLETED') return { alreadyCompleted: true };
      if (b.booking_status !== 'CONFIRMED') throw new BadRequestException('Booking not confirmed');

      // Use the frozen snapshot so admin fee changes never alter confirmed bookings.
      const rule = b.fee_rule_snapshot?.kind
        ? b.fee_rule_snapshot
        : await this.fees.resolveRule(c, { category: b.category, cityId: b.city_id, vehicleType: b.vehicle_type, operatorId: b.operator_id });
      const { platformFee, publisherReceives } = this.fees.onCompletion(b.category, rule, Number(b.base_amount), b.seats_count);

      await c.query(
        `UPDATE bookings SET booking_status='COMPLETED', completion_verified=TRUE, completed_at=now(),
                platform_fee=$2, settlement_status='PENDING' WHERE id=$1`,
        [bookingId, platformFee],
      );
      await c.query(
        `INSERT INTO settlements (booking_id, payee_user_id, operator_id, gross, platform_fee, net)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (booking_id) DO NOTHING`,
        [bookingId, b.publisher_id, b.operator_id, b.base_amount, platformFee, publisherReceives],
      );
      const earningsLedger = b.operator_id ? 'OPERATOR_EARNINGS' : 'PUBLISHER_EARNINGS';
      await c.query(
        `INSERT INTO ledger_entries (ledger, entry_type, amount, user_id, booking_id, reference, idempotency_key)
         VALUES ('PLATFORM_REVENUE','CREDIT',$1,NULL,$3,'platform-fee',$4),
                ($5,'CREDIT',$2,$6,$3,'earnings',$7)`,
        [platformFee, publisherReceives, bookingId, `fee-${bookingId}`, earningsLedger, b.publisher_id, `earn-${bookingId}`],
      );

      const cb = await this.cashback.creditIfEligible(c, bookingId);
      return { alreadyCompleted: false, platformFee, publisherReceives, cashback: cb };
    });
  }

  async cancelBooking(bookingId: string) {
    const refundId = await withTransaction(this.pool, async (c) => {
      const { rows } = await c.query(`SELECT booking_status FROM bookings WHERE id=$1 FOR UPDATE`, [bookingId]);
      if (!rows[0]) throw new BadRequestException('Booking not found');
      if (rows[0].booking_status === 'COMPLETED') throw new BadRequestException('Completed bookings cannot be cancelled');
      if (rows[0].booking_status === 'CANCELLED') return null; // idempotent
      await c.query(`UPDATE bookings SET booking_status='CANCELLED', platform_fee=0 WHERE id=$1`, [bookingId]);
      await this.seats.releaseSeats(c, bookingId);
      await this.cashback.reverseForBooking(c, bookingId);
      await this.wallet.restoreInTx(c, bookingId);
      await c.query(`UPDATE payments SET status='FAILED' WHERE booking_id=$1 AND status='PENDING'`, [bookingId]);
      return this.refunds.initiateInTx(c, bookingId, 'Booking cancelled'); // null if nothing was paid
    });
    if (refundId) await this.refunds.dispatchToGateway(refundId);
    return { cancelled: true, refundId };
  }

  /**
   * Cancels unpaid bookings that have held seats/cashback too long (run by a scheduler/SQS job later).
   * Never touches bookings with a successful payment.
   */
  async expireStaleUnpaid(): Promise<number> {
    const { rows } = await this.pool.query(
      `SELECT id FROM bookings WHERE booking_status='REQUESTED' AND payment_status IN ('PENDING','FAILED')
          AND created_at < now() - ($1 || ' minutes')::interval LIMIT 200`, [String(STALE_UNPAID_MINUTES)]);
    let n = 0;
    for (const r of rows) { try { await this.cancelBooking(r.id); n++; } catch { /* continue with the rest */ } }
    return n;
  }
}

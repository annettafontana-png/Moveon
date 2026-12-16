import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { Observable, merge, interval, map } from 'rxjs';
import { PG_POOL } from '../../db/db.module';
import { withTransaction } from '../../db/tx';
import { REALTIME_BUS, RealtimeBus } from '../realtime/bus';
import { BookingAccessService } from '../realtime/booking-access.service';
import { ROUTING_PROVIDER, RoutingProvider } from './routing.provider';

const MIN_INTERVAL_MS = 1500;
const STALE_AFTER_S = 60;
const PRE_DEPARTURE_WINDOW_MIN = 60;

export const sseFromBus = (bus: RealtimeBus, channel: string): Observable<{ data: unknown }> =>
  merge(
    new Observable<{ data: unknown }>((sub) => {
      const off = bus.subscribe(channel, (p) => { sub.next({ data: p }); if (p?.type === 'ended') sub.complete(); });
      return () => off();
    }),
    interval(25_000).pipe(map(() => ({ data: { type: 'ping' } }))), // keep-alive through proxies
  );

@Injectable()
export class TrackingService {
  constructor(
    @Inject(PG_POOL) private pool: Pool,
    @Inject(REALTIME_BUS) private bus: RealtimeBus,
    @Inject(ROUTING_PROVIDER) private routing: RoutingProvider,
    private access: BookingAccessService,
  ) {}

  /** Publisher/operator streams their position. Only while the trip is live (or about to depart). */
  async publishLocation(userId: string, listingId: string, b: { lat: number; lng: number; heading?: number; speed?: number }) {
    if (!Number.isFinite(b?.lat) || !Number.isFinite(b?.lng) || Math.abs(b.lat) > 90 || Math.abs(b.lng) > 180) throw new BadRequestException('Invalid coordinates');
    const heading = Number.isFinite(b.heading) && b.heading! >= 0 && b.heading! <= 360 ? b.heading! : null;
    const speed = Number.isFinite(b.speed) && b.speed! >= 0 && b.speed! < 80 ? b.speed! : null; // m/s

    const q = await this.pool.query(
      `SELECT l.trip_status, l.departs_at, COALESCE(l.publisher_id, bo.owner_user_id) AS owner_id
         FROM listings l LEFT JOIN bus_operators bo ON bo.id=l.operator_id WHERE l.id=$1`, [listingId]);
    const l = q.rows[0];
    if (!l || l.owner_id !== userId) throw new NotFoundException('Listing not found');
    if (!['SCHEDULED', 'STARTED'].includes(l.trip_status)) throw new ConflictException('Trip is not active');
    if (l.trip_status === 'SCHEDULED' && new Date(l.departs_at).getTime() - Date.now() > PRE_DEPARTURE_WINDOW_MIN * 60e3)
      throw new ConflictException(`Location sharing opens ${PRE_DEPARTURE_WINDOW_MIN} minutes before departure`);

    const up = await this.pool.query(
      `INSERT INTO trip_last_location (listing_id, lat, lng, heading, speed) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (listing_id) DO UPDATE SET lat=$2, lng=$3, heading=$4, speed=$5, updated_at=now()
         WHERE trip_last_location.updated_at < now() - ($6 || ' milliseconds')::interval
       RETURNING updated_at`, [listingId, b.lat, b.lng, heading, speed, String(MIN_INTERVAL_MS)]);
    if (!up.rowCount) return { accepted: false, reason: 'too_frequent' };
    await this.pool.query(`INSERT INTO trip_location_points (listing_id, lat, lng) VALUES ($1,$2,$3)`, [listingId, b.lat, b.lng]);
    await this.bus.publish(`trip:${listingId}`, { type: 'location', lat: b.lat, lng: b.lng, heading, speed, at: up.rows[0].updated_at });
    return { accepted: true };
  }

  /** Passenger (with a confirmed, paid booking) or the owner can view. Nobody else, ever. */
  private async assertViewer(userId: string, bookingId: string) {
    const a = await this.access.resolve(userId, bookingId);
    if (a.role === 'PASSENGER' && (a.bookingStatus !== 'CONFIRMED' || a.paymentStatus !== 'SUCCESS'))
      throw new ForbiddenException('Live tracking is available for confirmed, paid bookings');
    if (!['SCHEDULED', 'STARTED'].includes(a.tripStatus)) throw new ConflictException('Trip is not active');
    return a;
  }

  async snapshot(userId: string, bookingId: string) {
    const a = await this.assertViewer(userId, bookingId);
    const loc = await this.pool.query(`SELECT lat, lng, heading, speed, updated_at FROM trip_last_location WHERE listing_id=$1`, [a.listingId]);
    const l = loc.rows[0];
    const target = a.pickupVerified ? a.dest : a.origin;
    const eta = l ? await this.routing.estimate({ lat: l.lat, lng: l.lng }, target) : null;
    return {
      tripStatus: a.tripStatus, origin: a.origin, destination: a.dest, pickupVerified: a.pickupVerified,
      location: l ? { lat: l.lat, lng: l.lng, heading: l.heading, speed: l.speed, updatedAt: l.updated_at } : null,
      stale: l ? (Date.now() - +new Date(l.updated_at)) / 1000 > STALE_AFTER_S : null,
      eta: eta ? { ...eta, target: a.pickupVerified ? 'DESTINATION' : 'PICKUP' } : null,
    };
  }

  async stream(userId: string, bookingId: string) {
    const a = await this.assertViewer(userId, bookingId);
    return sseFromBus(this.bus, `trip:${a.listingId}`);
  }

  /** Ends the live trip. All pickup-verified bookings must be completed first. Wipes the live position (privacy). */
  async endTrip(userId: string, listingId: string) {
    return withTransaction(this.pool, async (c) => {
      const q = await c.query(
        `SELECT l.trip_status, COALESCE(l.publisher_id, bo.owner_user_id) AS owner_id
           FROM listings l LEFT JOIN bus_operators bo ON bo.id=l.operator_id WHERE l.id=$1 FOR UPDATE OF l`, [listingId]);
      const l = q.rows[0];
      if (!l || l.owner_id !== userId) throw new NotFoundException('Listing not found');
      if (l.trip_status === 'COMPLETED') return { ended: true, already: true };
      if (!['STARTED', 'SCHEDULED'].includes(l.trip_status)) throw new ConflictException('Trip cannot be ended');
      const open = await c.query(`SELECT count(*)::int AS n FROM bookings WHERE listing_id=$1 AND booking_status='CONFIRMED' AND pickup_verified_at IS NOT NULL`, [listingId]);
      if (open.rows[0].n > 0) throw new ConflictException('Complete all picked-up bookings before ending the trip');
      await c.query(`UPDATE listings SET trip_status='COMPLETED' WHERE id=$1`, [listingId]);
      await c.query(`DELETE FROM trip_last_location WHERE listing_id=$1`, [listingId]);
      return { ended: true };
    }).then(async (r) => { await this.bus.publish(`trip:${listingId}`, { type: 'ended' }); return r; });
  }
}

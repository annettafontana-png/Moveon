import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../db/db.module';

export interface BookingAccess {
  role: 'PASSENGER' | 'OWNER';
  bookingId: string; listingId: string;
  passengerId: string; ownerId: string;
  bookingStatus: string; paymentStatus: string; tripStatus: string;
  pickupVerified: boolean; departsAt: Date; completedAt: Date | null;
  origin: { name: string; lat: number; lng: number };
  dest: { name: string; lat: number; lng: number };
}

/** One place that decides who may see/act on a booking. Unrelated users always get 404 (no existence leak). */
@Injectable()
export class BookingAccessService {
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  async resolve(userId: string, bookingId: string): Promise<BookingAccess> {
    const { rows } = await this.pool.query(
      `SELECT b.id, b.passenger_id, b.booking_status, b.payment_status, b.pickup_verified_at, b.completed_at,
              l.id AS listing_id, l.trip_status, l.departs_at, l.origin_name, l.origin_lat, l.origin_lng, l.dest_name, l.dest_lat, l.dest_lng,
              COALESCE(l.publisher_id, bo.owner_user_id) AS owner_id
         FROM bookings b JOIN listings l ON l.id=b.listing_id LEFT JOIN bus_operators bo ON bo.id=l.operator_id
        WHERE b.id=$1`, [bookingId]);
    const r = rows[0];
    if (!r) throw new NotFoundException('Booking not found');
    const role = r.passenger_id === userId ? 'PASSENGER' : r.owner_id === userId ? 'OWNER' : null;
    if (!role) throw new NotFoundException('Booking not found');
    return {
      role, bookingId: r.id, listingId: r.listing_id, passengerId: r.passenger_id, ownerId: r.owner_id,
      bookingStatus: r.booking_status, paymentStatus: r.payment_status, tripStatus: r.trip_status,
      pickupVerified: !!r.pickup_verified_at, departsAt: r.departs_at, completedAt: r.completed_at,
      origin: { name: r.origin_name, lat: r.origin_lat, lng: r.origin_lng },
      dest: { name: r.dest_name, lat: r.dest_lat, lng: r.dest_lng },
    };
  }
}

import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { AuthModule } from './modules/auth/auth.module';
import { PlatformFeesModule } from './modules/platform-fees/platform-fees.module';
import { SeatInventoryModule } from './modules/seat-inventory/seat-inventory.module';
import { CashbackModule } from './modules/cashback/cashback.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CheckoutModule } from './modules/checkout/checkout.module';
import { HealthController } from './health.controller';

/**
 * Modular monolith: each module has clear boundaries so it can be extracted later.
 * Planned: users, verification, vehicles, carpool, taxi, bus, bike, commute,
 * matching, search, wallet, settlements, refunds, notifications, chat,
 * tracking, ratings, reports, disputes, fraud, admin, analytics.
 */
@Module({
  imports: [DbModule, AuthModule, PlatformFeesModule, SeatInventoryModule, CashbackModule, BookingsModule, CheckoutModule],
  controllers: [HealthController],
})
export class AppModule {}

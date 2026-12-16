import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { AuthModule } from './modules/auth/auth.module';
import { PlatformFeesModule } from './modules/platform-fees/platform-fees.module';
import { SeatInventoryModule } from './modules/seat-inventory/seat-inventory.module';
import { CashbackModule } from './modules/cashback/cashback.module';
import { RefundsModule } from './modules/refunds/refunds.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CheckoutModule } from './modules/checkout/checkout.module';
import { ListingsModule } from './modules/listings/listings.module';
import { HealthController } from './health.controller';

/**
 * Modular monolith: each module has clear boundaries so it can be extracted later.
 * Planned: users, verification, vehicles, wallet, settlements payouts, notifications, chat,
 * tracking, ratings, reports, disputes, fraud, admin, analytics.
 */
@Module({
  imports: [DbModule, AuthModule, PlatformFeesModule, SeatInventoryModule, CashbackModule, RefundsModule, BookingsModule, CheckoutModule, ListingsModule],
  controllers: [HealthController],
})
export class AppModule {}

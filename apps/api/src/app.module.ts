import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { AuthModule } from './modules/auth/auth.module';
import { PlatformFeesModule } from './modules/platform-fees/platform-fees.module';
import { SeatInventoryModule } from './modules/seat-inventory/seat-inventory.module';
import { CashbackModule } from './modules/cashback/cashback.module';
import { RefundsModule } from './modules/refunds/refunds.module';
import { WalletModule } from './modules/wallet/wallet.module';
import { SettlementsModule } from './modules/settlements/settlements.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CheckoutModule } from './modules/checkout/checkout.module';
import { ListingsModule } from './modules/listings/listings.module';
import { SafetyModule } from './modules/safety/safety.module';
import { VerificationModule } from './modules/verification/verification.module';
import { BusModule } from './modules/bus/bus.module';
import { LiveModule } from './modules/live/live.module';
import { AdminModule } from './modules/admin/admin.module';
import { HealthController } from './health.controller';

/**
 * Modular monolith: each module has clear boundaries so it can be extracted later.
 * Planned: users/profile, notifications worker (outbox), disputes, fraud rules, analytics.
 */
@Module({
  imports: [
    DbModule, AuthModule, PlatformFeesModule, SeatInventoryModule, CashbackModule, RefundsModule, WalletModule,
    SettlementsModule, BookingsModule, CheckoutModule, ListingsModule, SafetyModule, VerificationModule, BusModule, LiveModule, AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}

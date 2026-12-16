import { Module } from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { BookingsController } from './bookings.controller';
import { PlatformFeesModule } from '../platform-fees/platform-fees.module';
import { SeatInventoryModule } from '../seat-inventory/seat-inventory.module';
import { CashbackModule } from '../cashback/cashback.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PlatformFeesModule, SeatInventoryModule, CashbackModule, AuthModule],
  providers: [BookingsService],
  controllers: [BookingsController],
  exports: [BookingsService],
})
export class BookingsModule {}

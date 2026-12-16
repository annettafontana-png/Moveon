import { Global, Module } from '@nestjs/common';
import { REALTIME_BUS, createBus } from './bus';
import { BookingAccessService } from './booking-access.service';

@Global()
@Module({
  providers: [{ provide: REALTIME_BUS, useFactory: createBus }, BookingAccessService],
  exports: [REALTIME_BUS, BookingAccessService],
})
export class RealtimeModule {}

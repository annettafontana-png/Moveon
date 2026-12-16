import { Module } from '@nestjs/common';
import { TrackingService } from './tracking.service';
import { TrackingController } from './tracking.controller';
import { HaversineRoutingProvider, ROUTING_PROVIDER } from './routing.provider';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  providers: [TrackingService, { provide: ROUTING_PROVIDER, useClass: HaversineRoutingProvider }],
  controllers: [TrackingController],
  exports: [TrackingService],
})
export class TrackingModule {}

import { Body, Controller, Get, MessageEvent, Param, Post, Sse, UseGuards } from '@nestjs/common';
import { Observable } from 'rxjs';
import { TrackingService } from './tracking.service';
import { JwtAuthGuard, CurrentUser } from '../auth/guards';
import { JwtPayload } from '../auth/jwt';

@Controller('tracking')
@UseGuards(JwtAuthGuard)
export class TrackingController {
  constructor(private t: TrackingService) {}

  @Post('listings/:listingId/location')
  location(@CurrentUser() u: JwtPayload, @Param('listingId') id: string, @Body() b: any) { return this.t.publishLocation(u.sub, id, b); }

  @Post('listings/:listingId/end')
  end(@CurrentUser() u: JwtPayload, @Param('listingId') id: string) { return this.t.endTrip(u.sub, id); }

  @Get('bookings/:bookingId')
  snapshot(@CurrentUser() u: JwtPayload, @Param('bookingId') id: string) { return this.t.snapshot(u.sub, id); }

  /** Server-Sent Events. Access is checked once at connect; the stream completes when the trip ends. */
  @Sse('bookings/:bookingId/stream')
  async stream(@CurrentUser() u: JwtPayload, @Param('bookingId') id: string): Promise<Observable<MessageEvent>> {
    return (await this.t.stream(u.sub, id)) as Observable<MessageEvent>;
  }
}

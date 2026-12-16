import { Controller, Param, Post } from '@nestjs/common';
import { BookingsService } from './bookings.service';

@Controller('bookings')
export class BookingsController {
  constructor(private bookings: BookingsService) {}

  // TODO: guard with auth + role checks (publisher/operator of the listing only)
  @Post(':id/complete')
  complete(@Param('id') id: string) {
    return this.bookings.completeBooking(id);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string) {
    return this.bookings.cancelBooking(id);
  }
}

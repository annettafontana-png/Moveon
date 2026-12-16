import { Body, Controller, Get, MessageEvent, Param, ParseIntPipe, Post, Query, Sse, UseGuards } from '@nestjs/common';
import { Observable } from 'rxjs';
import { ChatService } from './chat.service';
import { JwtAuthGuard, CurrentUser } from '../auth/guards';
import { JwtPayload } from '../auth/jwt';

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private chat: ChatService) {}

  @Get(':bookingId/messages')
  list(@CurrentUser() u: JwtPayload, @Param('bookingId') id: string, @Query('after') after?: string) {
    return this.chat.list(u.sub, id, after ? Number(after) : undefined);
  }

  @Post(':bookingId/messages')
  send(@CurrentUser() u: JwtPayload, @Param('bookingId') id: string, @Body() b: { body: string }) { return this.chat.send(u.sub, id, b?.body); }

  @Sse(':bookingId/stream')
  async stream(@CurrentUser() u: JwtPayload, @Param('bookingId') id: string): Promise<Observable<MessageEvent>> {
    return (await this.chat.stream(u.sub, id)) as Observable<MessageEvent>;
  }

  @Post(':bookingId/messages/:messageId/report')
  report(@CurrentUser() u: JwtPayload, @Param('bookingId') id: string, @Param('messageId', ParseIntPipe) mid: number) { return this.chat.reportMessage(u.sub, id, mid); }
}

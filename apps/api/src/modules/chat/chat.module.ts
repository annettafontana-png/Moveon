import { Module } from '@nestjs/common';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';
import { CallsController, CallsService, CALL_PROVIDER, NotConfiguredCallProvider } from './calls';
import { SafetyModule } from '../safety/safety.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule, SafetyModule],
  providers: [ChatService, CallsService, { provide: CALL_PROVIDER, useClass: NotConfiguredCallProvider }],
  controllers: [ChatController, CallsController],
})
export class ChatModule {}

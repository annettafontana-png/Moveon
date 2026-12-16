import { Body, Controller, Post } from '@nestjs/common';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('otp/request')
  request(@Body() b: { phone: string }) { return this.auth.requestOtp(b?.phone); }

  @Post('otp/verify')
  verify(@Body() b: { phone: string; code: string }) { return this.auth.verifyOtp(b?.phone, b?.code); }
}

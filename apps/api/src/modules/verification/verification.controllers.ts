import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { VerificationService } from './verification.service';
import { VerificationAdminService } from './verification-admin.service';
import { JwtAuthGuard, RolesGuard, Roles, CurrentUser } from '../auth/guards';
import { JwtPayload } from '../auth/jwt';

@Controller('verification')
@UseGuards(JwtAuthGuard)
export class VerificationController {
  constructor(private v: VerificationService) {}

  @Get('status') status(@CurrentUser() u: JwtPayload) { return this.v.status(u.sub); }
  @Get('vehicles') vehicles(@CurrentUser() u: JwtPayload) { return this.v.listVehicles(u.sub); }
  @Post('vehicles') addVehicle(@CurrentUser() u: JwtPayload, @Body() b: any) { return this.v.registerVehicle(u.sub, b); }
  @Post('bus-operator') addOperator(@CurrentUser() u: JwtPayload, @Body() b: any) { return this.v.registerOperator(u.sub, b); }
  @Post('documents') upload(@CurrentUser() u: JwtPayload, @Body() b: any) { return this.v.createUpload(u.sub, b); }
  @Post('requests') submit(@CurrentUser() u: JwtPayload, @Body() b: any) { return this.v.submit(u.sub, b); }
}

@Controller('admin/verification')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'VERIFICATION_STAFF')
export class VerificationAdminController {
  constructor(private a: VerificationAdminService) {}

  @Get('requests') list(@Query('status') s?: string) { return this.a.list(s); }
  @Get('requests/:id') detail(@Param('id') id: string) { return this.a.detail(id); }
  @Post('documents/:id/review') review(@CurrentUser() u: JwtPayload, @Param('id') id: string, @Body() b: any) { return this.a.reviewDocument(u.sub, id, b); }
  @Post('requests/:id/decision') decide(@CurrentUser() u: JwtPayload, @Param('id') id: string, @Body() b: any) { return this.a.decide(u.sub, id, b); }

  /** Handler-level role overrides the class-level one: only ADMIN may run the expiry job. */
  @Post('jobs/expire-documents') @Roles('ADMIN') expire(@CurrentUser() u: JwtPayload) { return this.a.expireDocuments(u.sub); }
}

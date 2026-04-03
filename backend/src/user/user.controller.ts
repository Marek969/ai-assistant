import { Controller, Get, Put, Post, Body, UseGuards, Req } from '@nestjs/common';
import { UserService } from './user.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';
import { UpdateUserPreferencesDto } from './dto/update-user-preferences.dto';

@Controller('user')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard)
export class UserController {
  constructor(private userService: UserService) {}

  @Get('preferences')
  async getPreferences(@Req() req) {
    return this.userService.getUserPreferences(req.user.id);
  }

  @Put('preferences')
  async updatePreferences(@Req() req, @Body() body: UpdateUserPreferencesDto) {
    return this.userService.updateUserPreferences(req.user.id, body);
  }

  @Post('consent')
  async giveConsent(@Req() req, @Body() body: { consent: boolean }) {
    return this.userService.updateUserPreferences(req.user.id, {
      data_consent_given: body.consent,
      consent_date: body.consent ? new Date() : undefined,
    });
  }

  @Get('export-data')
  async exportData(@Req() req) {
    return this.userService.exportUserData(req.user.id);
  }

  @Get('preference-history')
  async preferenceHistory(@Req() req) {
    return this.userService.getUserPreferenceHistory(req.user.id);
  }
}

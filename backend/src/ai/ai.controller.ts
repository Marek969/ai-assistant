import { Controller, Get, Post, UseGuards, Req } from '@nestjs/common';
import { AiService } from './ai.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';

@Controller('ai')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard)
export class AiController {
  constructor(private aiService: AiService) {}

  @Post('generate-insight')
  async generateInsight(@Req() req) {
    return this.aiService.generateHealthInsight(req.user.id);
  }

  @Get('insights')
  async getInsights(@Req() req) {
    return this.aiService.getUserInsights(req.user.id);
  }

  @Get('latest-insight')
  async getLatestInsight(@Req() req) {
    return this.aiService.getLatestInsight(req.user.id);
  }
}

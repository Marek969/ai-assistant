import { Controller, Get, Post, UseGuards, Req, Query } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';

@Controller('analytics')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard)
export class AnalyticsController {
  constructor(private analyticsService: AnalyticsService) {}

  @Post('snapshot')
  async createSnapshot(@Req() req) {
    return this.analyticsService.createSnapshot(req.user.id);
  }

  @Get('weight-history')
  async getWeightHistory(@Req() req, @Query('startDate') startDate?: string, @Query('endDate') endDate?: string) {
    const start = startDate ? new Date(startDate) : undefined;
    const end = endDate ? new Date(endDate) : undefined;
    return this.analyticsService.getWeightHistory(req.user.id, start, end);
  }

  @Get('weekly-summary')
  async getWeeklySummary(@Req() req) {
    return this.analyticsService.getWeeklySummary(req.user.id);
  }

  @Get('monthly-summary')
  async getMonthlySummary(@Req() req) {
    return this.analyticsService.getMonthlySummary(req.user.id);
  }

  @Get('progress-chart')
  async getProgressChart(@Req() req, @Query('days') days?: string) {
    const daysNum = days ? parseInt(days, 10) : 30;
    return this.analyticsService.getProgressChart(req.user.id, daysNum);
  }
}

import { Controller, Get, Post, Put, Body, UseGuards, Req, Inject, forwardRef } from '@nestjs/common';
import { HealthService } from './health.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';
import { AnalyticsService } from '../analytics/analytics.service';
import { CreateDietaryPreferenceDto } from './dto/create-dietary-preference.dto';
import { CreateFitnessAssessmentDto } from './dto/create-fitness-assessment.dto';
import { CreateFitnessGoalDto } from './dto/create-fitness-goal.dto';
import { UpsertHealthProfileDto } from './dto/upsert-health-profile.dto';

@Controller('health')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard)
export class HealthController {
  constructor(
    private healthService: HealthService,
    @Inject(forwardRef(() => AnalyticsService))
    private analyticsService: AnalyticsService,
  ) {}

  @Post('profile')
  async createProfile(@Req() req, @Body() body: UpsertHealthProfileDto) {
    return this.healthService.createHealthProfile(req.user.id, body);
  }

  @Get('profile')
  async getProfile(@Req() req) {
    return this.healthService.getHealthProfile(req.user.id).catch(() => null);
  }

  @Put('profile')
  async updateProfile(@Req() req, @Body() body: UpsertHealthProfileDto) {
    const updated = await this.healthService.updateHealthProfile(req.user.id, body);
    
    // Create snapshot when weight changes
    if (body.weight_kg !== undefined) {
      await this.analyticsService.createSnapshot(req.user.id);
    }
    
    return updated;
  }

  @Post('goal')
  async createGoal(@Req() req, @Body() body: CreateFitnessGoalDto) {
    return this.healthService.createFitnessGoal(req.user.id, body);
  }

  @Get('goals')
  async getGoals(@Req() req) {
    return this.healthService.getFitnessGoals(req.user.id);
  }

  @Post('assessment')
  async createAssessment(@Req() req, @Body() body: CreateFitnessAssessmentDto) {
    return this.healthService.createFitnessAssessment(req.user.id, body);
  }

  @Get('assessment')
  async getAssessment(@Req() req) {
    return this.healthService.getFitnessAssessment(req.user.id);
  }

  @Post('dietary')
  async createDietary(@Req() req, @Body() body: CreateDietaryPreferenceDto) {
    return this.healthService.createDietaryPreference(req.user.id, body);
  }

  @Get('dietary')
  async getDietary(@Req() req) {
    return this.healthService.getDietaryPreferences(req.user.id);
  }

  @Get('bmi')
  async getBMI(@Req() req) {
    const profile = await this.healthService.getHealthProfile(req.user.id).catch(() => null);
    if (!profile || !profile.height_cm || !profile.weight_kg) {
      return { bmi: null, classification: null };
    }
    const bmi = this.healthService.calculateBMI(profile.height_cm, profile.weight_kg);
    return {
      bmi: Math.round(bmi * 100) / 100,
      classification: this.healthService.getBMIClassification(bmi),
    };
  }

  @Get('wellness-score')
  async getWellnessScore(@Req() req) {
    const profile = await this.healthService.getHealthProfile(req.user.id).catch(() => null);
    if (!profile) return { wellness_score: 0 };
    const score = await this.healthService.calculateWellnessScore(req.user.id).catch(() => 0);
    return { wellness_score: score };
  }
}
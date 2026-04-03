import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { HealthProfile } from './health-profile.entity';
import { FitnessGoal } from './fitness-goal.entity';
import { FitnessAssessment } from './fitness-assessment.entity';
import { DietaryPreference } from './dietary-preference.entity';
import { AnalyticsModule } from '../analytics/analytics.module';
import { ProgressSnapshot } from '../analytics/progress-snapshot.entity';
import { MealPlan } from '../meal/mealplan.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([HealthProfile, FitnessGoal, FitnessAssessment, DietaryPreference, ProgressSnapshot, MealPlan]),
    forwardRef(() => AnalyticsModule),
  ],
  controllers: [HealthController],
  providers: [HealthService],
  exports: [HealthService],
})
export class HealthModule {}
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalyticsModule } from '../analytics/analytics.module';
import { ProgressSnapshot } from '../analytics/progress-snapshot.entity';
import { HealthModule } from '../health/health.module';
import { MealPlan } from '../meal/mealplan.entity';
import { UserModule } from '../user/user.module';
import { AssistantController } from './assistant.controller';
import { AssistantSession } from './assistant-session.entity';
import { AssistantService } from './assistant.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([AssistantSession, MealPlan, ProgressSnapshot]),
    HealthModule,
    AnalyticsModule,
    UserModule,
  ],
  controllers: [AssistantController],
  providers: [AssistantService],
  exports: [AssistantService],
})
export class AssistantModule {}
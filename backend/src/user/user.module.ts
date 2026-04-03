import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity';
import { UserPreference } from './user-preference.entity';
import { UserPreferenceHistory } from './user-preference-history.entity';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { HealthModule } from '../health/health.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, UserPreference, UserPreferenceHistory]),
    HealthModule,
    AnalyticsModule,
    AiModule,
  ],
  providers: [UserService],
  controllers: [UserController],
  exports: [UserService, TypeOrmModule],
})
export class UserModule {}
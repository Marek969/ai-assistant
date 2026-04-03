import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Meal } from './meal.entity';
import { MealPlan } from './mealplan.entity';
import { MealController } from './meal.controller';
import { MealPlanController } from './mealplan.controller';
import { MealService } from './meal.service';
import { MealPlanService } from './mealplan.service';
import { RecipeModule } from '../recipe/recipe.module';
import { AiModule } from '../ai/ai.module';
import { HealthModule } from '../health/health.module';
import { UserModule } from '../user/user.module';
import { MealPlannerController } from './meal-planner.controller';
import { MealPlannerService } from './meal-planner.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Meal, MealPlan]),
    RecipeModule,
    AiModule,
    HealthModule,
    UserModule,
  ],
  controllers: [MealController, MealPlanController, MealPlannerController],
  providers: [MealService, MealPlanService, MealPlannerService],
  exports: [MealService, MealPlanService, MealPlannerService, TypeOrmModule],
})
export class MealModule {}

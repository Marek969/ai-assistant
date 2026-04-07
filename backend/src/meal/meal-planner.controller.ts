import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { MealPlannerService } from './meal-planner.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';

@Controller('meal-planner')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard)
export class MealPlannerController {
  constructor(private readonly mealPlannerService: MealPlannerService) {}

  @Post('generate')
  generateMealPlan(
    @Req() req,
    @Body() body: { duration: 'daily' | 'weekly'; date: string; mealsPerDay?: number },
  ) {
    return this.mealPlannerService.generateMealPlan({
      userId: req.user.id,
      duration: body.duration,
      date: body.date,
      mealsPerDay: body.mealsPerDay,
    });
  }

  @Post(':id/shopping-list')
  getShoppingList(@Param('id') id: string) {
    return this.mealPlannerService.generateShoppingList(Number(id));
  }

  @Post(':id/meals/:mealId/shopping-list')
  getMealShoppingList(@Param('id') id: string, @Param('mealId') mealId: string) {
    return this.mealPlannerService.generateShoppingListForMeal(Number(id), Number(mealId));
  }

  @Put(':id/shopping-list')
  updateShoppingList(
    @Param('id') id: string,
    @Body() body: { category: string; item: string; quantity?: number; remove?: boolean },
  ) {
    return this.mealPlannerService.updateShoppingList(Number(id), body);
  }

  @Put(':id/swap')
  swapMeals(
    @Param('id') id: string,
    @Body() body: { fromMealId: number; toMealId: number },
  ) {
    return this.mealPlannerService.swapMeals(Number(id), body.fromMealId, body.toMealId);
  }

  @Put(':id/meals/:mealId/time')
  updateMealTime(
    @Param('id') id: string,
    @Param('mealId') mealId: string,
    @Req() req,
    @Body() body: { scheduled_time: string },
  ) {
    return this.mealPlannerService.updateMealScheduledTime(
      Number(id),
      Number(mealId),
      req.user.id,
      body.scheduled_time,
    );
  }

  @Delete(':id/meals/:mealId')
  deleteMeal(
    @Param('id') id: string,
    @Param('mealId') mealId: string,
    @Req() req,
  ) {
    return this.mealPlannerService.deleteMealFromPlan(Number(id), Number(mealId), req.user.id);
  }

  @Get(':id/versions')
  versions(@Param('id') id: string) {
    return this.mealPlannerService.getPlanVersions(Number(id));
  }

  @Post(':id/restore')
  restoreVersion(
    @Param('id') id: string,
    @Body() body: { versionId: number },
  ) {
    return this.mealPlannerService.restorePlanVersion(Number(id), Number(body.versionId));
  }

  @Post(':id/regenerate')
  regenerate(@Param('id') id: string) {
    return this.mealPlannerService.regeneratePlan(Number(id));
  }

  @Post(':id/regenerate-meal')
  regenerateMeal(
    @Param('id') id: string,
    @Body() body: { mealId: number },
  ) {
    return this.mealPlannerService.regenerateSingleMeal(Number(id), Number(body.mealId));
  }

  @Post(':id/replace-meal')
  replaceMeal(
    @Param('id') id: string,
    @Body() body: { mealId: number; recipeId: number },
  ) {
    return this.mealPlannerService.replaceMealWithAlternative(Number(id), Number(body.mealId), Number(body.recipeId));
  }

  @Get('nutrition/trends')
  nutritionTrends(@Req() req) {
    return this.mealPlannerService.getNutritionTrends(req.user.id);
  }

  @Get(':id/nutrition-summary')
  nutritionSummary(@Param('id') id: string, @Req() req) {
    return this.mealPlannerService.getNutritionSummary(Number(id), req.user.id);
  }

  @Post('nutrition/calculate')
  calculateNutrition(
    @Body() body: { ingredients: Array<{ name: string; quantity: number; unit: string }>; servings: number },
  ) {
    return this.mealPlannerService.recalculateNutrition(body);
  }

  @Post(':id/manual-meal')
  addManualMeal(
    @Param('id') id: string,
    @Body() body: {
      name: string;
      meal_type: string;
      scheduled_time: string;
      calories?: number;
      protein?: number;
      carbs?: number;
      fats?: number;
    },
  ) {
    return this.mealPlannerService.addManualMeal(Number(id), body);
  }
}

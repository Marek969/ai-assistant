import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { MealPlanService } from './mealplan.service';
import { MealPlan } from './mealplan.entity';

@Controller('mealplans')
export class MealPlanController {
  constructor(private readonly mealPlanService: MealPlanService) {}

  @Get()
  findAll(): Promise<MealPlan[]> {
    return this.mealPlanService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: number): Promise<MealPlan | null> {
    return this.mealPlanService.findOne(id);
  }

  @Post()
  create(@Body() data: Partial<MealPlan>): Promise<MealPlan> {
    return this.mealPlanService.create(data);
  }
}

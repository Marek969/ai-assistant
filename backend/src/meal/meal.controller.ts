import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { MealService } from './meal.service';
import { Meal } from './meal.entity';

@Controller('meals')
export class MealController {
  constructor(private readonly mealService: MealService) {}

  @Get()
  findAll(): Promise<Meal[]> {
    return this.mealService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: number): Promise<Meal | null> {
    return this.mealService.findOne(id);
  }

  @Post()
  create(@Body() data: Partial<Meal>): Promise<Meal> {
    return this.mealService.create(data);
  }
}

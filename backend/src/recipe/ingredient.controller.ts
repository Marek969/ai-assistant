import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { IngredientService } from './ingredient.service';
import { Ingredient } from './ingredient.entity';

@Controller('ingredients')
export class IngredientController {
  constructor(private readonly ingredientService: IngredientService) {}

  @Get()
  findAll(): Promise<Ingredient[]> {
    return this.ingredientService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: number): Promise<Ingredient | null> {
    return this.ingredientService.findOne(id);
  }

  @Post()
  create(@Body() data: Partial<Ingredient>): Promise<Ingredient> {
    return this.ingredientService.create(data);
  }
}

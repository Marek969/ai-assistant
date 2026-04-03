import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Recipe } from './recipe.entity';
import { Ingredient } from './ingredient.entity';
import { RecipeReview } from './recipe-review.entity';
import { RecipeController } from './recipe.controller';
import { IngredientController } from './ingredient.controller';
import { RecipeService } from './recipe.service';
import { IngredientService } from './ingredient.service';

@Module({
  imports: [TypeOrmModule.forFeature([Recipe, Ingredient, RecipeReview])],
  controllers: [RecipeController, IngredientController],
  providers: [RecipeService, IngredientService],
  exports: [RecipeService, IngredientService, TypeOrmModule],
})
export class RecipeModule {}

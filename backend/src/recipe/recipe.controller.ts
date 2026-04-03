import { Controller, Get, Post, Body, Param, Query, Put, Req, UseGuards } from '@nestjs/common';
import { RecipeService } from './recipe.service';
import { Recipe } from './recipe.entity';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';

@Controller('recipes')
export class RecipeController {
  constructor(private readonly recipeService: RecipeService) {}

  @Get()
  findAll(
    @Query('q') q?: string,
    @Query('ingredient') ingredient?: string,
    @Query('cuisine') cuisine?: string,
    @Query('dietaryTags') dietaryTags?: string,
    @Query('allergies') allergies?: string,
    @Query('maxTime') maxTime?: string,
    @Query('minCalories') minCalories?: string,
    @Query('maxCalories') maxCalories?: string,
    @Query('minProtein') minProtein?: string,
    @Query('maxProtein') maxProtein?: string,
    @Query('minCarbs') minCarbs?: string,
    @Query('maxCarbs') maxCarbs?: string,
    @Query('minFats') minFats?: string,
    @Query('maxFats') maxFats?: string,
    @Query('minVitaminD') minVitaminD?: string,
    @Query('minVitaminB12') minVitaminB12?: string,
    @Query('minIron') minIron?: string,
    @Query('minMagnesium') minMagnesium?: string,
    @Query('minPotassium') minPotassium?: string,
  ): Promise<Recipe[]> {
    if (q || ingredient || cuisine || dietaryTags || allergies || maxTime || minCalories || maxCalories || minProtein || maxProtein || minCarbs || maxCarbs || minFats || maxFats || minVitaminD || minVitaminB12 || minIron || minMagnesium || minPotassium) {
      return this.recipeService.searchRecipes({
        query: q,
        ingredient,
        cuisine,
        dietaryTags: dietaryTags ? dietaryTags.split(',').map(x => x.trim()) : undefined,
        allergies: allergies ? allergies.split(',').map(x => x.trim()) : undefined,
        maxTime: maxTime ? Number(maxTime) : undefined,
        minCalories: minCalories ? Number(minCalories) : undefined,
        maxCalories: maxCalories ? Number(maxCalories) : undefined,
        minProtein: minProtein ? Number(minProtein) : undefined,
        maxProtein: maxProtein ? Number(maxProtein) : undefined,
        minCarbs: minCarbs ? Number(minCarbs) : undefined,
        maxCarbs: maxCarbs ? Number(maxCarbs) : undefined,
        minFats: minFats ? Number(minFats) : undefined,
        maxFats: maxFats ? Number(maxFats) : undefined,
        minVitaminD: minVitaminD ? Number(minVitaminD) : undefined,
        minVitaminB12: minVitaminB12 ? Number(minVitaminB12) : undefined,
        minIron: minIron ? Number(minIron) : undefined,
        minMagnesium: minMagnesium ? Number(minMagnesium) : undefined,
        minPotassium: minPotassium ? Number(minPotassium) : undefined,
      });
    }

    return this.recipeService.findAll();
  }

  @Get('rag/search')
  ragSearch(@Query('q') q: string, @Query('limit') limit?: string) {
    return this.recipeService.ragSearch(q || '', limit ? Number(limit) : 5);
  }

  @Get(':id')
  findOne(@Param('id') id: number): Promise<Recipe | null> {
    return this.recipeService.findOne(id);
  }

  @Post()
  create(@Body() data: Partial<Recipe>): Promise<Recipe> {
    return this.recipeService.create(data);
  }

  @Post('generate-custom')
  generateCustom(
    @Body()
    body: {
      query?: string;
      cuisine?: string;
      dietaryTags?: string[];
      allergies?: string[];
      maxTime?: number;
    },
  ): Promise<Recipe> {
    return this.recipeService.generateCustomRecipe(body || {});
  }

  @Get(':id/reviews')
  listReviews(@Param('id') id: number) {
    return this.recipeService.getRecipeReviews(Number(id));
  }

  @Post(':id/reviews')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard)
  createReview(
    @Req() req,
    @Param('id') id: number,
    @Body() body: { rating: number; comment?: string },
  ) {
    return this.recipeService.addRecipeReview({
      userId: req.user.id,
      recipeId: Number(id),
      rating: Number(body.rating),
      comment: body.comment || '',
    });
  }

  @Put('reviews/:reviewId/moderate')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard)
  moderateReview(
    @Param('reviewId') reviewId: number,
    @Body() body: { approved: boolean },
  ) {
    return this.recipeService.moderateRecipeReview(Number(reviewId), Boolean(body.approved));
  }
}

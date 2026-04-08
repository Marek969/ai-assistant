import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Recipe } from './recipe.entity';
import { Ingredient } from './ingredient.entity';
import { Groq } from 'groq-sdk';
import { RecipeReview } from './recipe-review.entity';

@Injectable()
export class RecipeService {
  private groq: Groq;

  constructor(
    @InjectRepository(Recipe)
    private recipeRepository: Repository<Recipe>,
    @InjectRepository(Ingredient)
    private ingredientRepository: Repository<Ingredient>,
    @InjectRepository(RecipeReview)
    private recipeReviewRepository: Repository<RecipeReview>,
  ) {
    this.groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  }

  findAll(): Promise<Recipe[]> {
    return this.recipeRepository.find({ relations: ['ingredients'] });
  }

  findOne(id: number): Promise<Recipe | null> {
    return this.recipeRepository.findOne({ where: { id }, relations: ['ingredients'] });
  }

  findByIds(ids: number[]): Promise<Recipe[]> {
    if (!ids || ids.length === 0) return Promise.resolve([]);
    return this.recipeRepository.find({ where: { id: In(ids) }, relations: ['ingredients'] });
  }

  create(data: Partial<Recipe>): Promise<Recipe> {
    const recipe = this.recipeRepository.create({
      ...data,
      embedding: this.embedText(
        `${data.title || ''} ${data.cuisine || ''} ${(data.dietary_tags || []).join(' ')} ${data.summary || ''}`,
      ),
    });
    return this.recipeRepository.save(recipe);
  }

  async ragSearch(query: string, limit = 5): Promise<Array<Recipe & { relevance_score: number }>> {
    const recipes = await this.recipeRepository.find({ relations: ['ingredients'], take: 300 });
    const queryVec = this.embedText(query);

    return recipes
      .map(r => ({
        ...r,
        relevance_score: Number((
          this.cosineSimilarity(queryVec, r.embedding || this.embedText(`${r.title} ${r.cuisine} ${r.summary}`)) +
          Math.min(0.25, (Number(r.avg_rating || 0) / 5) * 0.2) +
          Math.min(0.1, Number(r.review_count || 0) * 0.005) +
          (r.community_verified ? 0.05 : 0)
        ).toFixed(6)),
      }))
      .sort((a, b) => b.relevance_score - a.relevance_score)
      .slice(0, limit);
  }

  private embedText(text: string): number[] {
    const vec = new Array(16).fill(0);
    const normalized = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
    for (const token of normalized.split(/\s+/).filter(Boolean)) {
      let hash = 0;
      for (let i = 0; i < token.length; i++) {
        hash = (hash * 31 + token.charCodeAt(i)) >>> 0;
      }
      vec[hash % vec.length] += 1;
    }
    const norm = Math.sqrt(vec.reduce((acc, x) => acc + x * x, 0)) || 1;
    return vec.map(x => Number((x / norm).toFixed(6)));
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    const len = Math.min(a.length, b.length);
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < len; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    return dot / ((Math.sqrt(na) || 1) * (Math.sqrt(nb) || 1));
  }

  async searchRecipes(filters: {
    query?: string;
    ingredient?: string;
    cuisine?: string;
    dietaryTags?: string[];
    allergies?: string[];
    dislikedIngredients?: string[];
    maxTime?: number;
    minCalories?: number;
    maxCalories?: number;
    minProtein?: number;
    maxProtein?: number;
    minCarbs?: number;
    maxCarbs?: number;
    minFats?: number;
    maxFats?: number;
    minVitaminD?: number;
    minVitaminB12?: number;
    minIron?: number;
    minMagnesium?: number;
    minPotassium?: number;
    limit?: number;
  }): Promise<Recipe[]> {
    const qb = this.recipeRepository
      .createQueryBuilder('recipe')
      .leftJoinAndSelect('recipe.ingredients', 'ingredient');

    if (filters.query) {
      qb.andWhere('(LOWER(recipe.title) LIKE :q OR LOWER(recipe.cuisine) LIKE :q OR LOWER(recipe.summary) LIKE :q)', {
        q: `%${filters.query.toLowerCase()}%`,
      });
    }

    if (filters.ingredient) {
      qb.andWhere('LOWER(ingredient.label) LIKE :ingredient', {
        ingredient: `%${filters.ingredient.toLowerCase()}%`,
      });
    }

    if (filters.cuisine) {
      qb.andWhere('LOWER(recipe.cuisine) = :cuisine', { cuisine: filters.cuisine.toLowerCase() });
    }

    if (filters.dietaryTags?.length) {
      // All selected dietary tags must be present in recipe.dietary_tags.
      qb.andWhere('recipe.dietary_tags @> :dietaryTags', { dietaryTags: filters.dietaryTags });
    }

    if (filters.maxTime) {
      qb.andWhere('recipe.time <= :maxTime', { maxTime: filters.maxTime });
    }

    if (filters.minCalories != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->>'calories')::float, 0) >= :minCalories", { minCalories: filters.minCalories });
    }

    if (filters.maxCalories != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->>'calories')::float, 0) <= :maxCalories", { maxCalories: filters.maxCalories });
    }

    if (filters.minProtein != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->>'protein')::float, 0) >= :minProtein", { minProtein: filters.minProtein });
    }

    if (filters.maxProtein != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->>'protein')::float, 0) <= :maxProtein", { maxProtein: filters.maxProtein });
    }

    if (filters.minCarbs != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->>'carbs')::float, 0) >= :minCarbs", { minCarbs: filters.minCarbs });
    }

    if (filters.maxCarbs != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->>'carbs')::float, 0) <= :maxCarbs", { maxCarbs: filters.maxCarbs });
    }

    if (filters.minFats != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->>'fats')::float, 0) >= :minFats", { minFats: filters.minFats });
    }

    if (filters.maxFats != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->>'fats')::float, 0) <= :maxFats", { maxFats: filters.maxFats });
    }

    if (filters.minVitaminD != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->'micronutrients'->>'vitamin_d')::float, 0) >= :minVitaminD", { minVitaminD: filters.minVitaminD });
    }

    if (filters.minVitaminB12 != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->'micronutrients'->>'vitamin_b12')::float, 0) >= :minVitaminB12", { minVitaminB12: filters.minVitaminB12 });
    }

    if (filters.minIron != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->'micronutrients'->>'iron')::float, 0) >= :minIron", { minIron: filters.minIron });
    }

    if (filters.minMagnesium != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->'micronutrients'->>'magnesium')::float, 0) >= :minMagnesium", { minMagnesium: filters.minMagnesium });
    }

    if (filters.minPotassium != null) {
      qb.andWhere("COALESCE((recipe.nutrition_summary->'micronutrients'->>'potassium')::float, 0) >= :minPotassium", { minPotassium: filters.minPotassium });
    }

    if (filters.allergies?.length) {
      for (const [index, allergy] of filters.allergies.entries()) {
        qb.andWhere(
          `NOT EXISTS (
            SELECT 1
            FROM recipe_ingredients ri
            JOIN ingredients ai ON ai.id = ri."ingredientsId"
            WHERE ri."recipesId" = recipe.id
              AND LOWER(ai.label) LIKE :allergy${index}
          )`,
          {
            [`allergy${index}`]: `%${allergy.toLowerCase()}%`,
          },
        );
      }
    }

    if (filters.dislikedIngredients?.length) {
      for (const [index, disliked] of filters.dislikedIngredients.entries()) {
        qb.andWhere(
          `NOT EXISTS (
            SELECT 1
            FROM recipe_ingredients ri
            JOIN ingredients di ON di.id = ri."ingredientsId"
            WHERE ri."recipesId" = recipe.id
              AND LOWER(di.label) LIKE :disliked${index}
          )`,
          {
            [`disliked${index}`]: `%${disliked.toLowerCase()}%`,
          },
        );
      }
    }

    qb.distinct(true);
    qb.limit(filters.limit || 50);

    return qb.getMany();
  }

  async getRecipeReviews(recipeId: number) {
    return this.recipeReviewRepository.find({
      where: { recipe_id: recipeId, approved: true },
      order: { created_at: 'DESC' },
      take: 50,
    });
  }

  async addRecipeReview(input: { userId: number; recipeId: number; rating: number; comment: string }) {
    const recipe = await this.recipeRepository.findOne({ where: { id: input.recipeId } });
    if (!recipe) {
      throw new NotFoundException('Recipe not found');
    }
    if (!Number.isFinite(input.rating) || input.rating < 1 || input.rating > 5) {
      throw new BadRequestException('rating must be between 1 and 5');
    }

    const review = this.recipeReviewRepository.create({
      recipe_id: input.recipeId,
      user_id: input.userId,
      rating: input.rating,
      comment: input.comment || '',
      approved: false,
    });
    const saved = await this.recipeReviewRepository.save(review);
    return {
      review: saved,
      message: 'Review submitted and pending moderation.',
    };
  }

  async moderateRecipeReview(reviewId: number, approved: boolean) {
    const review = await this.recipeReviewRepository.findOne({ where: { id: reviewId } });
    if (!review) {
      throw new NotFoundException('Review not found');
    }

    review.approved = approved;
    await this.recipeReviewRepository.save(review);
    await this.refreshRecipeRatingSummary(review.recipe_id);
    return { ok: true, review_id: reviewId, approved };
  }

  private async refreshRecipeRatingSummary(recipeId: number) {
    const recipe = await this.recipeRepository.findOne({ where: { id: recipeId } });
    if (!recipe) return;

    const reviews = await this.recipeReviewRepository.find({ where: { recipe_id: recipeId, approved: true } });
    const count = reviews.length;
    const avg = count ? reviews.reduce((acc, item) => acc + Number(item.rating || 0), 0) / count : 0;

    recipe.review_count = count;
    recipe.avg_rating = Number(avg.toFixed(2));
    recipe.community_verified = count >= 3 && recipe.avg_rating >= 4;
    await this.recipeRepository.save(recipe);
  }

  private extractJson(text: string) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }
    return {};
  }

  async generateCustomRecipe(input: {
    query?: string;
    cuisine?: string;
    dietaryTags?: string[];
    allergies?: string[];
    maxTime?: number;
  }): Promise<Recipe> {
    const query = input.query?.trim() || 'balanced personalized meal';
    const rag = await this.ragSearch(`${query} ${input.cuisine || ''} ${(input.dietaryTags || []).join(' ')}`.trim(), 3);
    const examples = rag.map((recipe) => ({
      title: recipe.title,
      cuisine: recipe.cuisine,
      meal: recipe.meal,
      servings: recipe.servings,
      time: recipe.time,
      dietary_tags: recipe.dietary_tags,
      ingredient_details: recipe.ingredient_details || recipe.ingredients?.slice(0, 8).map((x) => ({
        id: x.id,
        label: x.label,
        quantity: x.quantity,
        unit: x.unit,
      })) || [],
      preparation: recipe.preparation,
      nutrition_summary: recipe.nutrition_summary,
    }));

    const ingredientCatalog = await this.ingredientRepository.find({ take: 300 });

    const fallbackBase = rag[0] || await this.recipeRepository.findOne({ where: {}, relations: ['ingredients'] });
    if (!fallbackBase) {
      throw new Error('No recipes available to generate a custom variation');
    }

    try {
      const prompt = `Create one custom recipe as JSON only.
Required fields:
title,cuisine,meal,servings,summary,time,difficulty_level,dietary_tags,source,img,preparation,ingredient_details,nutrition_summary.
Use standardized units: solids in gram, liquids in milliliter, energy in kcal, time in minutes.
Respect restrictions and allergies.

User request: ${query}
Cuisine preference: ${input.cuisine || 'any'}
Dietary tags: ${(input.dietaryTags || []).join(', ') || 'none'}
Allergies/intolerances: ${(input.allergies || []).join(', ') || 'none'}
Max time: ${input.maxTime || 45}

RAG examples:
${JSON.stringify(examples)}

Ingredient catalog sample:
${JSON.stringify(ingredientCatalog.slice(0, 80).map((x) => ({ id: x.id, label: x.label, unit: x.unit, quantity: x.quantity, nutrition: x.nutrition })))}

Return valid JSON object only.`;

      const completion = await this.groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.35,
        top_p: 0.9,
        max_tokens: 1100,
      });

      const content = completion.choices[0]?.message?.content || '{}';
      const parsed = this.extractJson(content);

      const ingredientDetails = Array.isArray(parsed.ingredient_details)
        ? parsed.ingredient_details
        : (fallbackBase.ingredient_details || []).slice(0, 8);

      const ingredientIds = ingredientDetails
        .map((x: any) => Number(x.id))
        .filter((x: number) => Number.isFinite(x) && x > 0);
      const ingredientEntities = ingredientIds.length
        ? await this.ingredientRepository.find({ where: { id: In(ingredientIds) } })
        : fallbackBase.ingredients || [];

      const nutrition = parsed.nutrition_summary || fallbackBase.nutrition_summary || { calories: 0, protein: 0, carbs: 0, fats: 0 };

      const data: Partial<Recipe> = {
        title: String(parsed.title || `${fallbackBase.title} Variation`),
        cuisine: String(parsed.cuisine || input.cuisine || fallbackBase.cuisine || 'International'),
        meal: String(parsed.meal || fallbackBase.meal || 'dinner'),
        servings: Number(parsed.servings || fallbackBase.servings || 2),
        ingredients: ingredientEntities,
        ingredient_details: ingredientDetails,
        summary: String(parsed.summary || `Customized recipe inspired by ${fallbackBase.title}.`),
        time: Number(parsed.time || input.maxTime || fallbackBase.time || 30),
        difficulty_level: String(parsed.difficulty_level || fallbackBase.difficulty_level || 'easy'),
        dietary_tags: Array.isArray(parsed.dietary_tags)
          ? parsed.dietary_tags
          : (input.dietaryTags?.length ? input.dietaryTags : (fallbackBase.dietary_tags || [])),
        source: 'ai-rag-custom',
        img: String(parsed.img || fallbackBase.img || ''),
        preparation: Array.isArray(parsed.preparation) ? parsed.preparation : (fallbackBase.preparation || []),
        nutrition_summary: {
          calories: Number(nutrition.calories || 0),
          protein: Number(nutrition.protein || 0),
          carbs: Number(nutrition.carbs || 0),
          fats: Number(nutrition.fats || 0),
        },
      };

      return this.create(data);
    } catch {
      const cloned: Partial<Recipe> = {
        title: `${fallbackBase.title} (Custom)` ,
        cuisine: input.cuisine || fallbackBase.cuisine,
        meal: fallbackBase.meal,
        servings: fallbackBase.servings,
        ingredients: fallbackBase.ingredients || [],
        ingredient_details: fallbackBase.ingredient_details || [],
        summary: `AI fallback variation based on ${fallbackBase.title}`,
        time: Math.min(input.maxTime || fallbackBase.time || 40, fallbackBase.time || 40),
        difficulty_level: fallbackBase.difficulty_level,
        dietary_tags: input.dietaryTags?.length ? input.dietaryTags : (fallbackBase.dietary_tags || []),
        source: 'ai-rag-fallback',
        img: fallbackBase.img,
        preparation: fallbackBase.preparation || [],
        nutrition_summary: fallbackBase.nutrition_summary || { calories: 0, protein: 0, carbs: 0, fats: 0 },
      };
      return this.create(cloned);
    }
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Groq } from 'groq-sdk';
import { MealPlan } from './mealplan.entity';
import { Meal } from './meal.entity';
import { RecipeService } from '../recipe/recipe.service';
import { IngredientService } from '../recipe/ingredient.service';
import { UserService } from '../user/user.service';
import { HealthService } from '../health/health.service';

type MacroTargets = { protein: number; carbs: number; fats: number };
type IngredientInput = { name: string; quantity: number; unit: string };

type DailyNutritionRow = {
  date: string;
  calories: number;
  targetCalories: number;
  delta: number;
};

@Injectable()
export class MealPlannerService {
  private groq: Groq;

  constructor(
    @InjectRepository(MealPlan)
    private readonly mealPlanRepository: Repository<MealPlan>,
    @InjectRepository(Meal)
    private readonly mealRepository: Repository<Meal>,
    private readonly recipeService: RecipeService,
    private readonly ingredientService: IngredientService,
    private readonly userService: UserService,
    private readonly healthService: HealthService,
  ) {
    this.groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  }

  private async sleep(ms: number) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async createGroqCompletionWithRetry(payload: {
    messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    temperature: number;
    maxTokens: number;
    topP?: number;
  }) {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await this.groq.chat.completions.create({
          model: 'llama-3.3-70b-versatile',
          messages: payload.messages,
          temperature: payload.temperature,
          top_p: payload.topP ?? 0.9,
          max_tokens: payload.maxTokens,
        });
      } catch (error) {
        if (attempt === maxAttempts) {
          throw this.mapGroqError(error);
        }
        await this.sleep(350 * attempt);
      }
    }

    throw new BadRequestException('AI request failed after retries');
  }

  private normalizePreferredTimesForDate(preferredTimes: Record<string, string>, date: string) {
    const normalized: Record<string, string> = {};
    for (const [mealKey, iso] of Object.entries(preferredTimes || {})) {
      const parsed = new Date(iso);
      if (Number.isNaN(parsed.getTime())) {
        continue;
      }
      const hours = String(parsed.getUTCHours()).padStart(2, '0');
      const minutes = String(parsed.getUTCMinutes()).padStart(2, '0');
      const seconds = String(parsed.getUTCSeconds()).padStart(2, '0');
      normalized[mealKey] = `${date}T${hours}:${minutes}:${seconds}.000Z`;
    }
    return normalized;
  }

  private normalizeDietaryTags(tags: string[] = []) {
    return Array.from(
      new Set(
        (tags || [])
          .map((value) => String(value || '').trim().toLowerCase().replace(/_/g, '-').replace(/\s+/g, '-'))
          .filter(Boolean),
      ),
    );
  }

  private normalizeIngredientTerms(values: string[] = []) {
    return Array.from(
      new Set(
        (values || [])
          .map((value) => String(value || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' '))
          .filter(Boolean),
      ),
    );
  }

  private mapGroqError(error: any) {
    const status = Number(error?.status || error?.response?.status || 0);
    const code = String(error?.code || error?.name || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();

    if (status === 429 || message.includes('rate limit')) {
      return new BadRequestException('AI rate limit reached. Please try again in a moment.');
    }
    if (status === 408 || code.includes('timeout') || message.includes('timeout')) {
      return new BadRequestException('AI request timed out. Please retry.');
    }
    if (message.includes('network') || message.includes('fetch') || code.includes('conn')) {
      return new BadRequestException('AI connectivity issue detected. Please retry shortly.');
    }
    if (status >= 500) {
      return new BadRequestException('AI service is temporarily unavailable. Please try again later.');
    }

    return new BadRequestException('AI request failed due to malformed response or invalid parameters.');
  }

  private buildWeeklyStructure(
    baseDate: string,
    mealsPerDay: number,
    preferredTimes: Record<string, string>,
    seedStructure: any[],
  ) {
    const targetMeals = Math.max(1, mealsPerDay);
    const defaultMeals = ['breakfast', 'lunch', 'dinner', 'snack1', 'snack2'].slice(0, targetMeals);
    const defaultTimes: Record<string, string> = {
      breakfast: '08:00:00',
      lunch: '12:30:00',
      dinner: '19:00:00',
      snack1: '16:00:00',
      snack2: '21:00:00',
    };

    const uniqueSeedByType = new Map<string, { meal_type: string; name: string }>();
    for (const item of seedStructure || []) {
      const type = String(item?.meal_type || '').toLowerCase().trim();
      if (!type || uniqueSeedByType.has(type)) continue;
      uniqueSeedByType.set(type, { meal_type: type, name: String(item?.name || type).trim() || type });
      if (uniqueSeedByType.size >= targetMeals) break;
    }

    const mealBlueprints = defaultMeals.map((mealType) => uniqueSeedByType.get(mealType) || {
      meal_type: mealType,
      name: mealType[0].toUpperCase() + mealType.slice(1),
    });

    const base = new Date(`${baseDate}T00:00:00.000Z`);
    if (Number.isNaN(base.getTime())) {
      return [] as Array<{ meal_type: string; name: string; time: string }>;
    }

    const resolveTime = (date: string, mealType: string, index: number) => {
      const preferred = preferredTimes[mealType];
      if (preferred) {
        const parsed = new Date(preferred);
        if (!Number.isNaN(parsed.getTime())) {
          const hh = String(parsed.getUTCHours()).padStart(2, '0');
          const mm = String(parsed.getUTCMinutes()).padStart(2, '0');
          const ss = String(parsed.getUTCSeconds()).padStart(2, '0');
          return `${date}T${hh}:${mm}:${ss}.000Z`;
        }
      }
      const byType = defaultTimes[mealType] || `${String(8 + index * 3).padStart(2, '0')}:00:00`;
      return `${date}T${byType}.000Z`;
    };

    const weekly: Array<{ meal_type: string; name: string; time: string }> = [];
    for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
      const dayDate = new Date(base.getTime() + dayOffset * 86400000).toISOString().slice(0, 10);
      mealBlueprints.forEach((blueprint, index) => {
        weekly.push({
          meal_type: blueprint.meal_type,
          name: blueprint.name,
          time: resolveTime(dayDate, blueprint.meal_type, index),
        });
      });
    }

    return weekly;
  }

  private async calculateNutritionViaFunctionCalling(ingredients: IngredientInput[], servings: number) {
    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      throw new BadRequestException('Missing parameters for nutrition calculation: ingredients are required');
    }
    if (!servings || servings <= 0) {
      throw new BadRequestException('Invalid value for nutrition calculation: servings must be greater than 0');
    }

    const functionSpec = {
      type: 'function' as const,
      function: {
        name: 'calculate_nutrition',
        description: 'Calculates nutritional information for a recipe ingredient list',
        parameters: {
          type: 'object',
          properties: {
            ingredients: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  quantity: { type: 'number' },
                  unit: { type: 'string' },
                },
                required: ['name', 'quantity', 'unit'],
              },
            },
            servings: { type: 'number' },
          },
          required: ['ingredients', 'servings'],
        },
      },
    };

    const payload = {
      ingredients,
      servings,
    };

    try {
      const completion = await this.groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages: [
          {
            role: 'system',
            content: 'Always call calculate_nutrition to compute nutrition and do not estimate values yourself.',
          },
          {
            role: 'user',
            content: `Compute nutrition for payload: ${JSON.stringify(payload)}`,
          },
        ],
        tools: [functionSpec],
        tool_choice: { type: 'function', function: { name: 'calculate_nutrition' } },
        temperature: 0,
        max_tokens: 120,
      });

      const toolCall = completion.choices?.[0]?.message?.tool_calls?.[0];
      const argsRaw = toolCall?.function?.arguments || '{}';
      const args = JSON.parse(argsRaw);

      if (!args.ingredients || !Array.isArray(args.ingredients) || args.ingredients.length === 0) {
        throw new BadRequestException('AI function call parsing error: ingredients are missing in function arguments.');
      }
      if (!args.servings || Number(args.servings) <= 0) {
        throw new BadRequestException('AI function call parsing error: servings are missing or invalid in function arguments.');
      }

      return await this.calculateNutrition(args.ingredients, Number(args.servings));
    } catch (error: any) {
      if (error instanceof BadRequestException) {
        return this.calculateNutrition(ingredients, servings);
      }
      return this.calculateNutrition(ingredients, servings);
    }
  }

  async generateMealPlan(input: {
    userId: number;
    duration: 'daily' | 'weekly';
    date: string;
    mealsPerDay?: number;
  }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
      throw new BadRequestException('Date must be ISO 8601 date format (YYYY-MM-DD)');
    }

    const healthProfile = await this.healthService.getHealthProfile(input.userId).catch(() => null);
    const goals = await this.healthService.getFitnessGoals(input.userId).catch(() => []);
    const assessment = await this.healthService.getFitnessAssessment(input.userId).catch(() => null);
    const dietaryPrefs = await this.healthService.getDietaryPreferences(input.userId).catch(() => []);

    if (!healthProfile || goals.length === 0 || !assessment || dietaryPrefs.length === 0) {
      throw new BadRequestException(
        'Health Data is required before generating a meal plan. Please complete Profile, Goal, Assessment, and Dietary sections first.',
      );
    }

    const preferences = await this.userService.getUserPreferences(input.userId);
    const preferenceHistory = await this.userService.getUserPreferenceHistory(input.userId).catch(() => []);
    const latestHistoricalSnapshot = preferenceHistory?.[0]?.snapshot || null;

    const effectivePreferences = {
      ...preferences,
      cuisine_preferences: (preferences.cuisine_preferences && preferences.cuisine_preferences.length > 0)
        ? preferences.cuisine_preferences
        : (latestHistoricalSnapshot?.cuisine_preferences || []),
      dietary_restrictions: (preferences.dietary_restrictions && preferences.dietary_restrictions.length > 0)
        ? preferences.dietary_restrictions
        : (latestHistoricalSnapshot?.dietary_restrictions || []),
      allergies: (preferences.allergies && preferences.allergies.length > 0)
        ? preferences.allergies
        : (latestHistoricalSnapshot?.allergies || []),
      disliked_ingredients: (preferences.disliked_ingredients && preferences.disliked_ingredients.length > 0)
        ? preferences.disliked_ingredients
        : (latestHistoricalSnapshot?.disliked_ingredients || []),
    };

    const normalizedDietaryRestrictions = this.normalizeDietaryTags(effectivePreferences.dietary_restrictions || []);
    const normalizedAllergies = this.normalizeIngredientTerms(effectivePreferences.allergies || []);
    const normalizedDisliked = this.normalizeIngredientTerms(effectivePreferences.disliked_ingredients || []);

    let recipes = await this.recipeService.searchRecipes({
      cuisine: effectivePreferences.cuisine_preferences?.[0],
      dietaryTags: normalizedDietaryRestrictions,
      allergies: normalizedAllergies,
      dislikedIngredients: normalizedDisliked,
      limit: 24,
    });

    if (!recipes || recipes.length === 0) {
      recipes = await this.recipeService.searchRecipes({
        dietaryTags: normalizedDietaryRestrictions,
        allergies: normalizedAllergies,
        dislikedIngredients: normalizedDisliked,
        limit: 24,
      });
    }

    if (!recipes || recipes.length === 0) {
      throw new BadRequestException('No recipes match the selected dietary restrictions and allergies. Please adjust filters.');
    }

    const strategy = await this.step1GenerateStrategy({ preferences: effectivePreferences, healthProfile, goals, duration: input.duration });
    const normalizedPreferredTimes = this.normalizePreferredTimesForDate(
      effectivePreferences.preferred_meal_times || {},
      input.date,
    );

    const requestedMealsPerDay = input.mealsPerDay || effectivePreferences.meals_per_day || 3;

    let structure = await this.step2GenerateStructure({
      strategy,
      mealsPerDay: requestedMealsPerDay,
      preferredTimes: normalizedPreferredTimes,
      date: input.date,
      duration: input.duration,
    });

    if (input.duration === 'weekly') {
      const expectedItems = Math.max(1, requestedMealsPerDay) * 7;
      if (!Array.isArray(structure) || structure.length < expectedItems) {
        structure = this.buildWeeklyStructure(input.date, requestedMealsPerDay, normalizedPreferredTimes, structure || []);
      }
    }

    const generatedMeals = await this.step3GenerateMeals({
      structure,
      recipes,
      macroTargets: effectivePreferences.macronutrient_targets as MacroTargets | null,
      calorieTarget: Number(effectivePreferences.calorie_target || 2000),
    });

    const plan = this.mealPlanRepository.create({
      user_id: input.userId,
      duration: input.duration,
      date: input.date,
      version: new Date().toISOString(),
      meals: generatedMeals,
    });
    const saved = await this.mealPlanRepository.save(plan);

    const refreshed = await this.mealPlanRepository.findOne({
      where: { id: saved.id },
      relations: ['meals', 'meals.recipes', 'meals.recipes.ingredients'],
    });
    if (!refreshed) {
      throw new NotFoundException('Meal plan not found after generation');
    }

    const enriched = await this.enrichMealPlanWithRecipeNames(refreshed);

    return {
      plan: enriched,
      strategy,
      structure,
      steps_used: ['assessment', 'structure', 'recipe_generation'],
    };
  }

  async generateShoppingList(mealPlanId: number) {
    const plan = await this.mealPlanRepository.findOne({ where: { id: mealPlanId }, relations: ['meals', 'meals.recipes', 'meals.recipes.ingredients'] });
    if (!plan) throw new NotFoundException('Meal plan not found');

    const categorized: Record<string, Array<{ item: string; quantity: number; unit: string }>> = {
      produce: [],
      protein: [],
      grains: [],
      dairy: [],
      pantry: [],
      other: [],
    };

    const bucketByName = (name: string): keyof typeof categorized => {
      const n = name.toLowerCase();
      if (/(tomato|cucumber|onion|lettuce|pepper|spinach|broccoli|carrot|fruit)/.test(n)) return 'produce';
      if (/(chicken|beef|tofu|fish|egg|lentil|beans)/.test(n)) return 'protein';
      if (/(rice|oat|quinoa|bread|pasta|flour)/.test(n)) return 'grains';
      if (/(milk|cheese|yogurt|butter)/.test(n)) return 'dairy';
      if (/(oil|salt|pepper|spice|sauce|vinegar)/.test(n)) return 'pantry';
      return 'other';
    };

    const pushItem = (category: keyof typeof categorized, item: string, quantity: number, unit: string) => {
      const existing = categorized[category].find((x) => x.item.toLowerCase() === item.toLowerCase() && x.unit === unit);
      if (existing) {
        existing.quantity = Number((existing.quantity + quantity).toFixed(1));
      } else {
        categorized[category].push({ item, quantity: Number(quantity.toFixed(1)), unit });
      }
    };

    for (const meal of plan.meals) {
      for (const recipe of meal.recipes || []) {
        for (const ing of recipe.ingredients || []) {
          const unit = ing.unit === 'gram' ? 'g' : ing.unit === 'milliliter' ? 'ml' : ing.unit;
          const category = bucketByName(ing.label);
          pushItem(category, ing.label, Number(ing.quantity || 0), unit);
        }
      }
    }

    plan.shopping_list = categorized;
    await this.mealPlanRepository.save(plan);

    return { meal_plan_id: mealPlanId, categories: categorized };
  }

  async generateShoppingListForMeal(mealPlanId: number, mealId: number) {
    const plan = await this.mealPlanRepository.findOne({ where: { id: mealPlanId }, relations: ['meals', 'meals.recipes', 'meals.recipes.ingredients'] });
    if (!plan) throw new NotFoundException('Meal plan not found');

    const meal = (plan.meals || []).find((m) => m.id === mealId);
    if (!meal) throw new NotFoundException('Meal not found in plan');

    const categorized: Record<string, Array<{ item: string; quantity: number; unit: string }>> = {
      produce: [],
      protein: [],
      grains: [],
      dairy: [],
      pantry: [],
      other: [],
    };

    const bucketByName = (name: string): keyof typeof categorized => {
      const n = name.toLowerCase();
      if (/(tomato|cucumber|onion|lettuce|pepper|spinach|broccoli|carrot|fruit)/.test(n)) return 'produce';
      if (/(chicken|beef|tofu|fish|egg|lentil|beans)/.test(n)) return 'protein';
      if (/(rice|oat|quinoa|bread|pasta|flour)/.test(n)) return 'grains';
      if (/(milk|cheese|yogurt|butter)/.test(n)) return 'dairy';
      if (/(oil|salt|pepper|spice|sauce|vinegar)/.test(n)) return 'pantry';
      return 'other';
    };

    const pushItem = (category: keyof typeof categorized, item: string, quantity: number, unit: string) => {
      const existing = categorized[category].find((x) => x.item.toLowerCase() === item.toLowerCase() && x.unit === unit);
      if (existing) {
        existing.quantity = Number((existing.quantity + quantity).toFixed(1));
      } else {
        categorized[category].push({ item, quantity: Number(quantity.toFixed(1)), unit });
      }
    };

    for (const recipe of meal.recipes || []) {
      for (const ing of recipe.ingredients || []) {
        const unit = ing.unit === 'gram' ? 'g' : ing.unit === 'milliliter' ? 'ml' : ing.unit;
        const category = bucketByName(ing.label);
        pushItem(category, ing.label, Number(ing.quantity || 0), unit);
      }
    }

    return { meal_plan_id: mealPlanId, meal_id: mealId, categories: categorized };
  }

  async updateShoppingList(
    mealPlanId: number,
    payload: { category: string; item: string; quantity?: number; remove?: boolean },
  ) {
    const plan = await this.mealPlanRepository.findOne({ where: { id: mealPlanId } });
    if (!plan) throw new NotFoundException('Meal plan not found');

    const categories = plan.shopping_list || {};
    const bucket = categories[payload.category] || [];
    const index = bucket.findIndex(x => x.item.toLowerCase() === payload.item.toLowerCase());

    if (index === -1) {
      throw new NotFoundException('Shopping list item not found');
    }

    if (payload.remove) {
      bucket.splice(index, 1);
    } else if (payload.quantity != null && payload.quantity > 0) {
      bucket[index].quantity = payload.quantity;
    } else {
      throw new BadRequestException('Either remove=true or positive quantity is required');
    }

    categories[payload.category] = bucket;
    plan.shopping_list = categories;
    await this.mealPlanRepository.save(plan);

    return { meal_plan_id: mealPlanId, categories };
  }

  async swapMeals(mealPlanId: number, fromMealId: number, toMealId: number) {
    const plan = await this.mealPlanRepository.findOne({ where: { id: mealPlanId }, relations: ['meals'] });
    if (!plan) throw new NotFoundException('Meal plan not found');

    const from = plan.meals.find(m => m.id === fromMealId);
    const to = plan.meals.find(m => m.id === toMealId);
    if (!from || !to) throw new BadRequestException('Meal ids are invalid for this plan');

    const fromTime = from.scheduled_time;
    const fromType = from.meal_type;
    from.scheduled_time = to.scheduled_time;
    from.meal_type = to.meal_type;
    to.scheduled_time = fromTime;
    to.meal_type = fromType;

    await this.mealRepository.save([from, to]);
    return { ok: true, swapped: [from.id, to.id] };
  }

  async getPlanVersions(basePlanId: number) {
    const current = await this.mealPlanRepository.findOne({ where: { id: basePlanId } });
    if (!current) throw new NotFoundException('Meal plan not found');

    const versions = await this.mealPlanRepository.find({
      where: { user_id: current.user_id, date: current.date, duration: current.duration },
      order: { created_at: 'DESC' },
    });

    return { current: current.id, versions };
  }

  async restorePlanVersion(currentPlanId: number, versionId: number) {
    const current = await this.mealPlanRepository.findOne({ where: { id: currentPlanId } });
    if (!current) {
      throw new NotFoundException('Current meal plan not found');
    }

    const selected = await this.mealPlanRepository.findOne({
      where: { id: versionId },
      relations: ['meals', 'meals.recipes'],
    });
    if (!selected) {
      throw new NotFoundException('Version to restore not found');
    }

    if (
      selected.user_id !== current.user_id ||
      selected.date !== current.date ||
      selected.duration !== current.duration
    ) {
      throw new BadRequestException('Version does not belong to the same plan family');
    }

    const clonedMeals = (selected.meals || []).map((meal) =>
      this.mealRepository.create({
        name: meal.name,
        meal_type: meal.meal_type,
        scheduled_time: meal.scheduled_time,
        recipes: meal.recipes || [],
        nutrition: meal.nutrition || { calories: 0, protein: 0, carbs: 0, fats: 0 },
        alternatives: meal.alternatives || [],
      }),
    );

    const restored = this.mealPlanRepository.create({
      user_id: current.user_id,
      duration: current.duration,
      date: current.date,
      version: new Date().toISOString(),
      parent_version_id: String(selected.id),
      meals: clonedMeals,
      shopping_list: selected.shopping_list || null,
    });

    const saved = await this.mealPlanRepository.save(restored);

    const refreshed = await this.mealPlanRepository.findOne({
      where: { id: saved.id },
      relations: ['meals', 'meals.recipes', 'meals.recipes.ingredients'],
    });
    if (!refreshed) {
      throw new NotFoundException('Meal plan not found after restore');
    }

    const enriched = await this.enrichMealPlanWithRecipeNames(refreshed);
    return { restored_from: selected.id, restored_to: enriched.id, plan: enriched };
  }

  async getNutritionTrends(userId: number) {
    const preferences = await this.userService.getUserPreferences(userId);
    const targetCalories = Number(preferences.calorie_target || 2000);

    const plans = await this.mealPlanRepository.find({
      where: { user_id: userId },
      relations: ['meals'],
      order: { created_at: 'DESC' },
    });

    // Keep the newest meal per date+time+meal_type slot across all plan versions,
    // then aggregate calories by actual scheduled date.
    const slotMap = new Map<string, { date: string; calories: number }>();

    for (const plan of plans) {
      for (const meal of plan.meals || []) {
        const mealDate = new Date(meal.scheduled_time as any);
        const dateKey = Number.isNaN(mealDate.getTime())
          ? String(plan.date || '').slice(0, 10)
          : mealDate.toISOString().slice(0, 10);

        if (!dateKey) continue;

        const minuteKey = Number.isNaN(mealDate.getTime())
          ? String(meal.scheduled_time || '').slice(0, 16)
          : mealDate.toISOString().slice(0, 16);
        const mealType = String(meal.meal_type || '').toLowerCase();
        const slotKey = `${dateKey}-${minuteKey}-${mealType}`;

        // Plans are iterated newest first, so first seen slot wins.
        if (!slotMap.has(slotKey)) {
          slotMap.set(slotKey, {
            date: dateKey,
            calories: Number(meal.nutrition?.calories || 0),
          });
        }
      }
    }

    const caloriesByDate = new Map<string, number>();
    for (const row of slotMap.values()) {
      caloriesByDate.set(row.date, Number((Number(caloriesByDate.get(row.date) || 0) + row.calories).toFixed(1)));
    }

    const daily: DailyNutritionRow[] = Array.from(caloriesByDate.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, calories]) => ({
        date,
        calories,
        targetCalories,
        delta: Number((calories - targetCalories).toFixed(1)),
      }));
    const weekly = daily.slice(-7);
    const monthly = daily.slice(-30);

    const summarize = (rows: DailyNutritionRow[]) => {
      const totalDelta = rows.reduce((sum, row) => sum + row.delta, 0);
      const avgDelta = rows.length ? totalDelta / rows.length : 0;
      return {
        days: rows.length,
        totalDelta: Number(totalDelta.toFixed(1)),
        avgDelta: Number(avgDelta.toFixed(1)),
        deficitDays: rows.filter((row) => row.delta < 0).length,
        surplusDays: rows.filter((row) => row.delta > 0).length,
      };
    };

    return {
      targetCalories,
      daily,
      weekly,
      monthly,
      weeklySummary: summarize(weekly),
      monthlySummary: summarize(monthly),
    };
  }

  async getNutritionSummary(planId: number, userId: number) {
    const plan = await this.mealPlanRepository.findOne({ where: { id: planId }, relations: ['meals', 'meals.recipes', 'meals.recipes.ingredients'] });
    if (!plan || plan.user_id !== userId) {
      throw new NotFoundException('Meal plan not found');
    }

    const preferences = await this.userService.getUserPreferences(userId);
    const totals = (plan.meals || []).reduce(
      (acc, meal) => {
        acc.calories += Number(meal.nutrition?.calories || 0);
        acc.protein += Number(meal.nutrition?.protein || 0);
        acc.carbs += Number(meal.nutrition?.carbs || 0);
        acc.fats += Number(meal.nutrition?.fats || 0);
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fats: 0 },
    );

    const target = Number(preferences.calorie_target || 2000);
    const delta = Number((totals.calories - target).toFixed(1));

    const micronutrients = {
      vitamin_d: 0,
      vitamin_b12: 0,
      iron: 0,
      magnesium: 0,
      potassium: 0,
    };

    for (const meal of plan.meals || []) {
      for (const recipe of (meal as any).recipes || []) {
        for (const ingredient of recipe.ingredients || []) {
          const micros = ingredient.nutrition?.micronutrients || {};
          micronutrients.vitamin_d += Number(micros.vitamin_d || 0);
          micronutrients.vitamin_b12 += Number(micros.vitamin_b12 || 0);
          micronutrients.iron += Number(micros.iron || 0);
          micronutrients.magnesium += Number(micros.magnesium || 0);
          micronutrients.potassium += Number(micros.potassium || 0);
        }
      }
    }

    const recommended = {
      vitamin_d: 15,
      vitamin_b12: 2.4,
      iron: 18,
      magnesium: 350,
      potassium: 3400,
    };

    const micronutrientCoverage = {
      percentage: Number(([
        micronutrients.vitamin_d / recommended.vitamin_d,
        micronutrients.vitamin_b12 / recommended.vitamin_b12,
        micronutrients.iron / recommended.iron,
        micronutrients.magnesium / recommended.magnesium,
        micronutrients.potassium / recommended.potassium,
      ].reduce((sum, ratio) => sum + Math.max(0, Math.min(1, ratio)), 0) / 5 * 100).toFixed(1)),
      deficiencies: Object.entries(micronutrients)
        .filter(([key, value]) => Number(value) < (recommended as any)[key] * 0.6)
        .map(([key]) => key),
    };

    const fallback = {
      summary:
        delta > 150
          ? 'Calorie intake is above target. Consider smaller portions for energy-dense meals and increase vegetables/protein for satiety.'
          : delta < -150
            ? 'Calorie intake is below target. Add a balanced snack or increase portions to avoid under-fueling.'
            : 'Calorie intake is close to target. Continue with consistent meal timing and macro balance.',
      suggestions: [
        'Use protein-rich breakfast to reduce cravings later in the day.',
        'Keep carbs around training windows for better energy stability.',
        'Adjust portions by 10-15% before fully regenerating the whole plan.',
      ],
      concerns: delta > 350 ? ['Persistent surplus may slow weight-loss goals.'] : delta < -350 ? ['Persistent deficit may reduce recovery and energy.'] : [],
      achievements: [Math.abs(delta) <= 150 ? 'Calorie target adherence is good.' : 'Meal structure remains consistent across the day.'],
    };

    try {
      const prompt = `Create concise JSON only: {summary:string,suggestions:string[],concerns:string[],achievements:string[]}.
Meal plan duration: ${plan.duration}
Date: ${plan.date}
Calorie target: ${target}
Totals: ${JSON.stringify(totals)}
Delta: ${delta}
Dietary restrictions: ${(preferences.dietary_restrictions || []).join(', ') || 'none'}
Allergies: ${(preferences.allergies || []).join(', ') || 'none'}
Return max 3 suggestions.`;

      const completion = await this.createGroqCompletionWithRetry({
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        topP: 0.9,
        maxTokens: 450,
      });
      const content = completion.choices[0]?.message?.content || '';
      const parsed = this.extractJson(content);
      return {
        totals,
        target,
        delta,
        micronutrients,
        recommendedMicronutrients: recommended,
        micronutrientCoverage,
        summary: parsed.summary || fallback.summary,
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 3) : fallback.suggestions,
        concerns: Array.isArray(parsed.concerns) ? parsed.concerns : fallback.concerns,
        achievements: Array.isArray(parsed.achievements) ? parsed.achievements : fallback.achievements,
      };
    } catch {
      return {
        totals,
        target,
        delta,
        micronutrients,
        recommendedMicronutrients: recommended,
        micronutrientCoverage,
        ...fallback,
      };
    }
  }

  async regeneratePlan(planId: number) {
    const existing = await this.mealPlanRepository.findOne({ where: { id: planId } });
    if (!existing) throw new NotFoundException('Meal plan not found');

    const generated = await this.generateMealPlan({
      userId: existing.user_id,
      duration: existing.duration as 'daily' | 'weekly',
      date: existing.date,
    });

    const updatedPlan = generated.plan as MealPlan;
    updatedPlan.parent_version_id = String(existing.id);
    const saved = await this.mealPlanRepository.save(updatedPlan);
    
    // Return the enriched plan result from the generation (which already has alternatives_expanded)
    return { previous: existing.id, regenerated: saved.id, plan: generated.plan };
  }

  async regenerateSingleMeal(planId: number, mealId: number) {
    const plan = await this.mealPlanRepository.findOne({ where: { id: planId }, relations: ['meals', 'meals.recipes'] });
    if (!plan) throw new NotFoundException('Meal plan not found');

    const meal = plan.meals.find((x) => x.id === mealId);
    if (!meal) throw new NotFoundException('Meal not found in plan');

    const preferences = await this.userService.getUserPreferences(plan.user_id);
    const normalizedDietaryRestrictions = this.normalizeDietaryTags(preferences.dietary_restrictions || []);
    const normalizedAllergies = this.normalizeIngredientTerms(preferences.allergies || []);
    const normalizedDisliked = this.normalizeIngredientTerms(preferences.disliked_ingredients || []);
    const recipes = await this.recipeService.searchRecipes({
      cuisine: preferences.cuisine_preferences?.[0],
      dietaryTags: normalizedDietaryRestrictions,
      allergies: normalizedAllergies,
      dislikedIngredients: normalizedDisliked,
      limit: 24,
    });

    const currentRecipeId = meal.recipes?.[0]?.id;
    const candidates = this.selectRagCandidates(recipes, `${meal.meal_type} ${meal.name}`)
      .filter((recipe) => recipe.id !== currentRecipeId);

    const selected = candidates[0];
    if (!selected) {
      throw new BadRequestException('No alternative recipe candidates found for this meal');
    }

    const ingredients = this.buildIngredientInputs(selected);
    let nutrition = ingredients.length > 0
      ? await this.calculateNutritionViaFunctionCalling(ingredients, selected.servings || 1)
      : null;

    const fallbackNutrition = this.getRecipeFallbackNutrition(selected);
    if ((!nutrition || this.isLikelyIncompleteNutrition(nutrition)) && fallbackNutrition) {
      nutrition = fallbackNutrition;
    }

    nutrition = nutrition || meal.nutrition || { calories: 0, protein: 0, carbs: 0, fats: 0 };

    meal.name = selected.title;
    meal.recipes = [selected];
    meal.nutrition = nutrition;
    meal.alternatives = candidates.slice(1, 4).map((r: any) => r.id);

    await this.mealRepository.save(meal);

    const refreshedPlan = await this.mealPlanRepository.findOne({ where: { id: planId }, relations: ['meals', 'meals.recipes'] });
    if (!refreshedPlan) throw new NotFoundException('Meal plan not found after regeneration');

    const enriched = await this.enrichMealPlanWithRecipeNames(refreshedPlan);
    return { meal_plan_id: planId, regenerated_meal_id: mealId, plan: enriched };
  }

  async addManualMeal(
    mealPlanId: number,
    payload: {
      name: string;
      meal_type: string;
      scheduled_time: string;
      calories?: number;
      protein?: number;
      carbs?: number;
      fats?: number;
    },
  ) {
    const plan = await this.mealPlanRepository.findOne({ where: { id: mealPlanId }, relations: ['meals'] });
    if (!plan) throw new NotFoundException('Meal plan not found');

    if (!payload.name || !payload.meal_type || !payload.scheduled_time) {
      throw new BadRequestException('name, meal_type and scheduled_time are required');
    }

    const scheduled = new Date(payload.scheduled_time);
    if (Number.isNaN(scheduled.getTime())) {
      throw new BadRequestException('scheduled_time must be ISO 8601 date-time');
    }

    const meal = this.mealRepository.create({
      mealplan_id: plan.id,
      name: payload.name,
      meal_type: payload.meal_type,
      scheduled_time: scheduled,
      recipes: [],
      alternatives: [],
      nutrition: {
        calories: payload.calories || 0,
        protein: payload.protein || 0,
        carbs: payload.carbs || 0,
        fats: payload.fats || 0,
      },
    });

    const saved = await this.mealRepository.save(meal);
    return { meal_plan_id: plan.id, meal: saved };
  }

  async updateMealScheduledTime(mealPlanId: number, mealId: number, userId: number, scheduledTime: string) {
    if (!scheduledTime) {
      throw new BadRequestException('scheduled_time is required');
    }

    const parsedTime = new Date(scheduledTime);
    if (Number.isNaN(parsedTime.getTime())) {
      throw new BadRequestException('scheduled_time must be ISO 8601 date-time');
    }

    const plan = await this.mealPlanRepository.findOne({
      where: { id: mealPlanId, user_id: userId },
      relations: ['meals', 'meals.recipes'],
    });
    if (!plan) {
      throw new NotFoundException('Meal plan not found');
    }

    const meal = plan.meals.find((item) => item.id === mealId);
    if (!meal) {
      throw new NotFoundException('Meal not found in plan');
    }

    meal.scheduled_time = parsedTime;
    await this.mealRepository.save(meal);

    const refreshedPlan = await this.mealPlanRepository.findOne({
      where: { id: mealPlanId, user_id: userId },
      relations: ['meals', 'meals.recipes'],
    });
    if (!refreshedPlan) {
      throw new NotFoundException('Meal plan not found after update');
    }

    const enriched = await this.enrichMealPlanWithRecipeNames(refreshedPlan);
    return { meal_plan_id: mealPlanId, meal_id: mealId, scheduled_time: parsedTime.toISOString(), plan: enriched };
  }

  async deleteMealFromPlan(mealPlanId: number, mealId: number, userId: number) {
    const plan = await this.mealPlanRepository.findOne({
      where: { id: mealPlanId, user_id: userId },
      relations: ['meals', 'meals.recipes'],
    });
    if (!plan) {
      throw new NotFoundException('Meal plan not found');
    }

    const meal = plan.meals.find((item) => item.id === mealId);
    if (!meal) {
      throw new NotFoundException('Meal not found in plan');
    }

    await this.mealRepository.remove(meal);

    const refreshedPlan = await this.mealPlanRepository.findOne({
      where: { id: mealPlanId, user_id: userId },
      relations: ['meals', 'meals.recipes', 'meals.recipes.ingredients'],
    });
    if (!refreshedPlan) {
      throw new NotFoundException('Meal plan not found after deletion');
    }

    (refreshedPlan as any).shopping_list = null;
    await this.mealPlanRepository.save(refreshedPlan);

    const enriched = await this.enrichMealPlanWithRecipeNames(refreshedPlan);
    return { meal_plan_id: mealPlanId, deleted_meal_id: mealId, plan: enriched };
  }

  async recalculateNutrition(input: { ingredients: IngredientInput[]; servings: number }) {
    return this.calculateNutritionViaFunctionCalling(input.ingredients, input.servings);
  }

  async replaceMealWithAlternative(planId: number, mealId: number, recipeId: number) {
    const plan = await this.mealPlanRepository.findOne({ where: { id: planId }, relations: ['meals', 'meals.recipes'] });
    if (!plan) throw new NotFoundException('Meal plan not found');

    const meal = plan.meals.find((m) => m.id === mealId);
    if (!meal) throw new NotFoundException('Meal not found in plan');

    if (!(meal.alternatives || []).includes(recipeId)) {
      throw new BadRequestException('Selected recipe is not in the available alternatives list for this meal');
    }

    const selected = await this.recipeService.findOne(recipeId);
    if (!selected) {
      throw new NotFoundException('Selected alternative recipe not found');
    }

    const ingredients = this.buildIngredientInputs(selected);
    let nutrition = ingredients.length > 0
      ? await this.calculateNutritionViaFunctionCalling(ingredients, selected.servings || 1)
      : null;

    const fallbackNutrition = this.getRecipeFallbackNutrition(selected);
    if ((!nutrition || this.isLikelyIncompleteNutrition(nutrition)) && fallbackNutrition) {
      nutrition = fallbackNutrition;
    }

    nutrition = nutrition || { calories: 0, protein: 0, carbs: 0, fats: 0 };

    meal.name = selected.title;
    meal.recipes = [selected];
    meal.nutrition = nutrition;
    meal.alternatives = (meal.alternatives || []).filter((id) => id !== recipeId);

    await this.mealRepository.save(meal);

    const refreshed = await this.mealPlanRepository.findOne({ where: { id: planId }, relations: ['meals', 'meals.recipes'] });
    if (!refreshed) throw new NotFoundException('Meal plan not found');

    const enriched = await this.enrichMealPlanWithRecipeNames(refreshed);
    return { meal_plan_id: planId, meal_id: mealId, replaced_with: recipeId, plan: enriched };
  }

  private async step1GenerateStrategy(input: { preferences: any; healthProfile: any; goals: any[]; duration: 'daily' | 'weekly' }) {
    const inferredCalories = this.estimateCalorieTarget(input.healthProfile, input.goals?.[0], input.preferences.calorie_target);
    const fallback = {
      calories: inferredCalories,
      macros: input.preferences.macronutrient_targets || { protein: 110, carbs: 220, fats: 65 },
      note: 'fallback strategy',
    };

    try {
      const prompt = `Analyze profile and recommend a nutrition strategy in JSON only.
    Return schema: {"calories":number,"macros":{"protein":number,"carbs":number,"fats":number},"note":string}

    Few-shot example A
    Input: goal=weight_loss, activity=light, calories_pref=1800, macros={"protein":120,"carbs":160,"fats":60}
    Output: {"calories":1800,"macros":{"protein":120,"carbs":160,"fats":60},"note":"Prioritize satiety with high-protein meals and moderate carbs around active periods."}

    Few-shot example B
    Input: goal=muscle_gain, activity=active, calories_pref=2800, macros={"protein":170,"carbs":320,"fats":80}
    Output: {"calories":2800,"macros":{"protein":170,"carbs":320,"fats":80},"note":"Use carb-forward pre/post-workout meals and evenly distribute protein across meals."}

    Now answer for this user only.
    Duration: ${input.duration}
    Timezone: ${input.preferences.timezone || 'UTC'}
    Calories target preference: ${input.preferences.calorie_target || 'unknown'}
    Estimated calories from profile and goals: ${inferredCalories}
    Macros: ${JSON.stringify(input.preferences.macronutrient_targets || {})}
    Activity: ${input.healthProfile?.activity_level || 'unknown'}
    Goal: ${JSON.stringify(input.goals?.[0] || {})}`;
      const completion = await this.createGroqCompletionWithRetry({
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        topP: 0.9,
        maxTokens: 350,
      });
      const text = completion.choices[0]?.message?.content || '';
      const parsed = this.extractJson(text);
      return { ...fallback, ...parsed };
    } catch {
      return fallback;
    }
  }

  private estimateCalorieTarget(profile: any, goal: any, explicitTarget?: number) {
    if (explicitTarget && explicitTarget > 0) {
      return explicitTarget;
    }

    const weight = Number(profile?.weight_kg || 0);
    const height = Number(profile?.height_cm || 0);
    const age = Number(profile?.age || 0);
    const gender = String(profile?.gender || '').toLowerCase();

    if (!weight || !height || !age) {
      return 2000;
    }

    const base = gender === 'female'
      ? 10 * weight + 6.25 * height - 5 * age - 161
      : 10 * weight + 6.25 * height - 5 * age + 5;

    const activityMultiplier: Record<string, number> = {
      sedentary: 1.2,
      light: 1.375,
      moderate: 1.55,
      active: 1.725,
      very_active: 1.9,
    };

    const tdee = base * (activityMultiplier[String(profile?.activity_level || '')] || 1.35);
    const goalType = String(goal?.goal_type || 'general_fitness');
    const adjusted = goalType === 'weight_loss' ? tdee - 300 : goalType === 'muscle_gain' ? tdee + 250 : tdee;
    return Math.max(1200, Math.round(adjusted));
  }

  private async step2GenerateStructure(input: {
    strategy: any;
    mealsPerDay: number;
    preferredTimes: Record<string, string>;
    date: string;
    duration: 'daily' | 'weekly';
  }) {
    const defaultMeals = ['breakfast', 'lunch', 'dinner', 'snack1', 'snack2'].slice(0, Math.max(1, input.mealsPerDay));
    const defaultTimes: Record<string, string> = {
      breakfast: '08:00:00',
      lunch: '12:30:00',
      dinner: '19:00:00',
      snack1: '16:00:00',
      snack2: '21:00:00',
    };

    const toIsoAtDate = (date: string, mealType: string, fallbackIndex = 0) => {
      const preferred = input.preferredTimes[mealType];
      if (preferred) {
        const parsed = new Date(preferred);
        if (!Number.isNaN(parsed.getTime())) {
          const hh = String(parsed.getUTCHours()).padStart(2, '0');
          const mm = String(parsed.getUTCMinutes()).padStart(2, '0');
          const ss = String(parsed.getUTCSeconds()).padStart(2, '0');
          return `${date}T${hh}:${mm}:${ss}.000Z`;
        }
      }

      const byMealType = defaultTimes[mealType] || '';
      if (byMealType) {
        return `${date}T${byMealType}.000Z`;
      }

      const hour = String(8 + fallbackIndex * 3).padStart(2, '0');
      return `${date}T${hour}:00:00.000Z`;
    };

    const buildWeeklyFallback = () => {
      const baseDate = new Date(`${input.date}T00:00:00.000Z`);
      if (Number.isNaN(baseDate.getTime())) {
        return [] as Array<{ meal_type: string; name: string; time: string }>;
      }

      const weekly: Array<{ meal_type: string; name: string; time: string }> = [];
      for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
        const date = new Date(baseDate.getTime() + dayOffset * 86400000).toISOString().slice(0, 10);
        defaultMeals.forEach((mealType, mealIndex) => {
          weekly.push({
            meal_type: mealType,
            name: mealType[0].toUpperCase() + mealType.slice(1),
            time: toIsoAtDate(date, mealType, mealIndex),
          });
        });
      }

      return weekly;
    };

    const fallback = defaultMeals.map((m, i) => ({
      meal_type: m,
      name: m[0].toUpperCase() + m.slice(1),
      time: toIsoAtDate(input.date, m, i),
    }));

    if (input.duration === 'weekly') {
      const weeklyStructure = buildWeeklyFallback();
      if (weeklyStructure.length > 0) {
        return weeklyStructure;
      }
    }

    const sanitizeStructure = (items: any[]) => {
      const seen = new Set<string>();
      const normalized: Array<{ meal_type: string; name: string; time: string }> = [];

      for (const item of items || []) {
        const mealType = String(item?.meal_type || '').trim().toLowerCase();
        const name = String(item?.name || '').trim();
        const time = String(item?.time || '').trim();

        if (!mealType || !name || !time || seen.has(mealType)) {
          continue;
        }

        const parsedTime = new Date(time);
        if (Number.isNaN(parsedTime.getTime())) {
          continue;
        }

        seen.add(mealType);
        normalized.push({ meal_type: mealType, name, time: parsedTime.toISOString() });

        if (normalized.length >= Math.max(1, input.mealsPerDay)) {
          break;
        }
      }

      if (normalized.length === 0) {
        return input.duration === 'weekly' ? buildWeeklyFallback() : fallback;
      }

      return normalized;
    };

    try {
      const prompt = `Create meal structure in JSON array with fields: meal_type,name,time(ISO8601).
Only return JSON array and ensure chronological order.

Few-shot example A
Input: mealsPerDay=3, date=2026-02-10, preferredTimes={"breakfast":"2026-02-10T07:30:00.000Z","lunch":"2026-02-10T12:30:00.000Z","dinner":"2026-02-10T18:30:00.000Z"}
Output: [{"meal_type":"breakfast","name":"Breakfast","time":"2026-02-10T07:30:00.000Z"},{"meal_type":"lunch","name":"Lunch","time":"2026-02-10T12:30:00.000Z"},{"meal_type":"dinner","name":"Dinner","time":"2026-02-10T18:30:00.000Z"}]

Few-shot example B
Input: mealsPerDay=4, date=2026-02-10, preferredTimes={}
Output: [{"meal_type":"breakfast","name":"Breakfast","time":"2026-02-10T08:00:00.000Z"},{"meal_type":"lunch","name":"Lunch","time":"2026-02-10T11:00:00.000Z"},{"meal_type":"dinner","name":"Dinner","time":"2026-02-10T14:00:00.000Z"},{"meal_type":"snack1","name":"Snack1","time":"2026-02-10T17:00:00.000Z"}]

Now create structure for this request:
Meals per day: ${input.mealsPerDay}
Preferred times: ${JSON.stringify(input.preferredTimes)}
Date: ${input.date}
Duration: ${input.duration}
Strategy: ${JSON.stringify(input.strategy)}`;
      const completion = await this.createGroqCompletionWithRetry({
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.25,
        topP: 0.9,
        maxTokens: 450,
      });
      const text = completion.choices[0]?.message?.content || '';
      const parsed = this.extractJson(text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return sanitizeStructure(parsed);
      }
      return fallback;
    } catch {
      return fallback;
    }
  }

  private buildIngredientInputs(recipe: any): IngredientInput[] {
    const detailed = Array.isArray(recipe?.ingredient_details) ? recipe.ingredient_details : [];
    if (detailed.length > 0) {
      return detailed
        .map((x: any) => ({
          name: String(x?.label || x?.name || '').trim(),
          quantity: Number(x?.quantity || 0),
          unit: String(x?.unit || 'gram').trim() || 'gram',
        }))
        .filter((x) => x.name && Number.isFinite(x.quantity) && x.quantity > 0);
    }

    return (recipe?.ingredients || [])
      .map((x: any) => ({
        name: String(x?.label || x?.name || '').trim(),
        quantity: Number(x?.quantity || 100),
        unit: String(x?.unit || 'gram').trim() || 'gram',
      }))
      .filter((x: IngredientInput) => x.name && Number.isFinite(x.quantity) && x.quantity > 0);
  }

  private getRecipeFallbackNutrition(recipe: any) {
    const source = recipe?.nutrition_summary || recipe?.nutrition || null;
    if (!source || typeof source !== 'object') return null;

    const calories = Number(source.calories || 0);
    const protein = Number(source.protein || 0);
    const carbs = Number(source.carbs || 0);
    const fats = Number(source.fats || 0);

    if (!Number.isFinite(calories)) return null;

    return {
      calories: Number(calories.toFixed(1)),
      protein: Number((Number.isFinite(protein) ? protein : 0).toFixed(1)),
      carbs: Number((Number.isFinite(carbs) ? carbs : 0).toFixed(1)),
      fats: Number((Number.isFinite(fats) ? fats : 0).toFixed(1)),
    };
  }

  private isLikelyIncompleteNutrition(nutrition: { calories: number; protein: number; carbs: number; fats: number }) {
    const calories = Number(nutrition?.calories || 0);
    const macrosSum = Number(nutrition?.protein || 0) + Number(nutrition?.carbs || 0) + Number(nutrition?.fats || 0);
    return calories < 30 || macrosSum <= 1;
  }

  private async step3GenerateMeals(input: { structure: any[]; recipes: any[]; macroTargets: MacroTargets | null; calorieTarget: number }) {
    const meals: Meal[] = [];
    const usedRecipeIds = new Set<number>();
    const itemsPerDay = new Map<string, number>();
    const titleUsageCount = new Map<string, number>();
    const lastTitleByMealType = new Map<string, string>();

    for (const item of input.structure || []) {
      const dayKey = String(item?.time || '').slice(0, 10);
      itemsPerDay.set(dayKey, Number(itemsPerDay.get(dayKey) || 0) + 1);
    }

    for (const item of input.structure) {
      const ragCandidates = this.selectRagCandidates(input.recipes, `${item.meal_type} ${item.name}`);
      const dayKey = String(item?.time || '').slice(0, 10);
      const dailyMealCount = Number(itemsPerDay.get(dayKey) || 3);
      const mealCalorieTarget = Math.max(250, Number((input.calorieTarget || 2000) / Math.max(1, dailyMealCount)));
      const mealTypeKey = String(item?.meal_type || '').toLowerCase();
      const previousTitleForType = String(lastTitleByMealType.get(mealTypeKey) || '').toLowerCase();
      const calorieCeiling = mealCalorieTarget * 1.25;

      const scoredCandidates = ragCandidates.map((candidate: any) => {
        const nutrition = this.getRecipeFallbackNutrition(candidate);
        const calories = Number(nutrition?.calories || 0);
        const normalizedTitle = String(candidate?.title || '').trim().toLowerCase();

        const usagePenalty = Number(titleUsageCount.get(normalizedTitle) || 0) * 450;
        const repetitionPenalty = previousTitleForType && normalizedTitle === previousTitleForType ? 900 : 0;
        const caloriePenalty = calories > 0
          ? (calories > calorieCeiling
              ? (calories - calorieCeiling) * 3.0
              : Math.abs(calories - mealCalorieTarget) * 0.5)
          : 1200;
        const usedPenalty = usedRecipeIds.has(candidate.id) ? 350 : 0;

        return {
          candidate,
          calories,
          score: caloriePenalty + usedPenalty + usagePenalty + repetitionPenalty,
        };
      });

      const withinCalorieCandidates = scoredCandidates.filter((entry: any) => entry.calories > 0 && entry.calories <= calorieCeiling);
      const rankedCandidates = (withinCalorieCandidates.length > 0 ? withinCalorieCandidates : scoredCandidates)
        .sort((a: any, b: any) => a.score - b.score);

      const selected = rankedCandidates[0]?.candidate || ragCandidates.find((candidate: any) => !usedRecipeIds.has(candidate.id)) || ragCandidates[0];
      if (selected?.id) {
        usedRecipeIds.add(selected.id);
      }

      const selectedTitle = String(selected?.title || '').trim().toLowerCase();
      if (selectedTitle) {
        titleUsageCount.set(selectedTitle, Number(titleUsageCount.get(selectedTitle) || 0) + 1);
        lastTitleByMealType.set(mealTypeKey, selectedTitle);
      }

      const ingredients = this.buildIngredientInputs(selected);
      let nutrition = ingredients.length > 0
        ? await this.calculateNutritionViaFunctionCalling(ingredients, selected?.servings || 1)
        : null;

      const fallbackNutrition = this.getRecipeFallbackNutrition(selected);
      if ((!nutrition || this.isLikelyIncompleteNutrition(nutrition)) && fallbackNutrition) {
        nutrition = fallbackNutrition;
      }

      nutrition = nutrition || { calories: 0, protein: 0, carbs: 0, fats: 0 };

      // If a selected meal is significantly above the per-meal target, scale portion-based nutrition.
      const selectedCalories = Number(nutrition?.calories || 0);
      const hardCap = mealCalorieTarget * 1.15;
      if (selectedCalories > hardCap && selectedCalories > 0) {
        const ratio = hardCap / selectedCalories;
        nutrition = {
          calories: Number((selectedCalories * ratio).toFixed(1)),
          protein: Number((Number(nutrition.protein || 0) * ratio).toFixed(1)),
          carbs: Number((Number(nutrition.carbs || 0) * ratio).toFixed(1)),
          fats: Number((Number(nutrition.fats || 0) * ratio).toFixed(1)),
        };
      }

      meals.push(this.mealRepository.create({
        name: selected?.title || item.name,
        meal_type: item.meal_type,
        scheduled_time: new Date(item.time),
        recipes: selected ? [selected] : [],
        nutrition,
        alternatives: ragCandidates.slice(1, 4).map((r: any) => r.id),
      }));
    }

    return meals;
  }

  // Function-calling style nutrition calculator used by meal generation and scaling flows.
  async calculateNutrition(ingredients: IngredientInput[], servings: number) {
    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      throw new BadRequestException('ingredients must be a non-empty array');
    }
    if (!servings || servings <= 0) {
      throw new BadRequestException('servings must be greater than 0');
    }

    const labels = ingredients.map(i => i.name.toLowerCase());
    const dbIngredients = await this.ingredientService.findByLabels(labels);

    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fats = 0;

    for (const req of ingredients) {
      const row = dbIngredients.find(r => r.label.toLowerCase() === req.name.toLowerCase());
      if (!row) continue;

      const base = row.quantity || 100;
      const factor = req.quantity / base;
      calories += (row.nutrition?.calories || 0) * factor;
      protein += (row.nutrition?.protein || 0) * factor;
      carbs += (row.nutrition?.carbs || 0) * factor;
      fats += (row.nutrition?.fats || 0) * factor;
    }

    return {
      calories: Number((calories / servings).toFixed(1)),
      protein: Number((protein / servings).toFixed(1)),
      carbs: Number((carbs / servings).toFixed(1)),
      fats: Number((fats / servings).toFixed(1)),
    };
  }

  private selectRagCandidates(recipes: any[], query: string) {
    const q = query.toLowerCase().split(/\s+/).filter(Boolean);
    return recipes
      .map(r => {
        const text = `${r.title} ${r.cuisine} ${(r.dietary_tags || []).join(' ')}`.toLowerCase();
        const score = q.reduce((acc, token) => (text.includes(token) ? acc + 1 : acc), 0);
        return { ...r, relevance_score: score / Math.max(1, q.length) };
      })
      .sort((a, b) => b.relevance_score - a.relevance_score);
  }

  private async enrichMealPlanWithRecipeNames(plan: MealPlan): Promise<any> {
    if (!plan.meals || plan.meals.length === 0) return plan;

    // Collect all alternative recipe IDs
    const allAlternativeIds = new Set<number>();
    for (const meal of plan.meals) {
      if (Array.isArray(meal.alternatives)) {
        meal.alternatives.forEach(id => allAlternativeIds.add(id));
      }
    }

    // Load all recipes at once
    const recipeIds = Array.from(allAlternativeIds);
    let recipeMap = new Map<number, string>();
    
    if (recipeIds.length > 0) {
      const recipes = await this.recipeService.findByIds(recipeIds);
      recipeMap = new Map(recipes.map(r => [r.id, r.title]));
    }

    // Transform meals with enriched alternative data
    const enrichedMeals = plan.meals.map(meal => ({
      ...meal,
      alternatives_expanded: (meal.alternatives || []).map(id => ({
        id,
        title: recipeMap.get(id) || `Recipe #${id}`,
      })),
    }));

    return {
      ...plan,
      meals: enrichedMeals,
    };
  }

  private extractJson(text: string) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }
    const arrStart = text.indexOf('[');
    const arrEnd = text.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd !== -1 && arrEnd > arrStart) {
      return JSON.parse(text.slice(arrStart, arrEnd + 1));
    }
    return {};
  }
}

import { DataSource } from 'typeorm';
import dataSource from '../data-source';
import { Ingredient } from './ingredient.entity';
import { Recipe } from './recipe.entity';

type TheMealDbCategory = { strCategory: string };
type TheMealDbMealStub = { idMeal: string; strMeal: string; strMealThumb: string };
type TheMealDbLookupResult = {
  meals: Array<{
    idMeal: string;
    strMeal: string;
    strCategory: string;
    strArea: string;
    strTags: string | null;
    strInstructions: string;
    strMealThumb: string;
    strSource: string | null;
    strYoutube: string | null;
    strIngredient1?: string | null;
    strIngredient2?: string | null;
    strIngredient3?: string | null;
    strIngredient4?: string | null;
    strIngredient5?: string | null;
    strIngredient6?: string | null;
    strIngredient7?: string | null;
    strIngredient8?: string | null;
    strIngredient9?: string | null;
    strIngredient10?: string | null;
    strIngredient11?: string | null;
    strIngredient12?: string | null;
    strIngredient13?: string | null;
    strIngredient14?: string | null;
    strIngredient15?: string | null;
    strIngredient16?: string | null;
    strIngredient17?: string | null;
    strIngredient18?: string | null;
    strIngredient19?: string | null;
    strIngredient20?: string | null;
    strMeasure1?: string | null;
    strMeasure2?: string | null;
    strMeasure3?: string | null;
    strMeasure4?: string | null;
    strMeasure5?: string | null;
    strMeasure6?: string | null;
    strMeasure7?: string | null;
    strMeasure8?: string | null;
    strMeasure9?: string | null;
    strMeasure10?: string | null;
    strMeasure11?: string | null;
    strMeasure12?: string | null;
    strMeasure13?: string | null;
    strMeasure14?: string | null;
    strMeasure15?: string | null;
    strMeasure16?: string | null;
    strMeasure17?: string | null;
    strMeasure18?: string | null;
    strMeasure19?: string | null;
    strMeasure20?: string | null;
  }>;
};

type ImportedIngredient = {
  id: number;
  label: string;
  quantity: number;
  unit: string;
  nutrition: {
    calories: number;
    carbs: number;
    protein: number;
    fats: number;
    micronutrients: {
      vitamin_d: number;
      vitamin_b12: number;
      iron: number;
      magnesium: number;
      potassium: number;
    };
  };
};

type ParsedRecipeIngredient = {
  ingredient: ImportedIngredient;
  detail: { id: number; label: string; quantity: number; unit: string };
};

const THEMEALDB_API = 'https://www.themealdb.com/api/json/v1/1';
const supportedDietaryTags = ['vegetarian', 'vegan', 'pescatarian', 'keto', 'low-carb', 'mediterranean', 'paleo', 'dash', 'low-fodmap', 'high-protein', 'high-fiber', 'gluten-free', 'dairy-free', 'halal', 'kosher', 'whole30', 'plant-forward'];

function normalizeLabel(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash * 31) + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function seededInt(seed: string, min: number, max: number): number {
  const hash = hashString(seed);
  return min + (hash % Math.max(1, max - min + 1));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\r/g, '\n')
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/g))
    .map((part) => part.trim())
    .filter(Boolean);
}

function inferMealType(meal: { strMeal: string; strCategory: string; strArea: string }): string {
  const text = `${meal.strMeal} ${meal.strCategory} ${meal.strArea}`.toLowerCase();
  if (/(breakfast|brunch|porridge|pancake|omelette|omelet|waffle|toast)/.test(text)) return 'breakfast';
  if (/(dessert|cake|cookie|pie|pudding|mousse|shake|smoothie|drink|cocktail|sorbet)/.test(text)) return 'snack';
  if (/(soup|salad|starter|appetizer|appetiser)/.test(text)) return 'lunch';
  if (/(rice|pasta|noodle|curry|stew|casserole|tagine|biryani|risotto|bake|roast|grill|beef|chicken|lamb|fish|seafood)/.test(text)) return 'dinner';
  return ['breakfast', 'lunch', 'dinner', 'snack'][seededInt(meal.strMeal, 0, 3)];
}

function inferDifficulty(ingredientCount: number, sentenceCount: number): string {
  const score = ingredientCount + sentenceCount;
  if (score <= 10) return 'easy';
  if (score <= 18) return 'medium';
  return 'hard';
}

function inferTime(ingredientCount: number, sentenceCount: number): number {
  return clamp(12 + ingredientCount * 3 + sentenceCount * 2, 10, 120);
}

function inferUnit(label: string, measure: string): string {
  const text = `${label} ${measure}`.toLowerCase();
  if (/(water|milk|oil|juice|vinegar|stock|broth|sauce|syrup|cream|beer|wine|coffee|tea|coconut milk)/.test(text)) return 'milliliter';
  return 'gram';
}

function inferQuantity(label: string, measure: string): { quantity: number; unit: string } {
  const normalizedMeasure = normalizeLabel(measure || '').toLowerCase();
  const normalizedLabel = label.toLowerCase();
  const unit = inferUnit(label, normalizedMeasure);

  const numericMatch = normalizedMeasure.match(/(\d+(?:\.\d+)?)/);
  const amount = numericMatch ? Number(numericMatch[1]) : 0;

  if (/(to taste|as needed|pinch|dash)/.test(normalizedMeasure)) {
    return { quantity: 5, unit: 'gram' };
  }

  if (!amount) {
    if (unit === 'milliliter') {
      return { quantity: 15, unit };
    }
    return { quantity: 50, unit };
  }

  if (/(tbsp|tablespoon|tablespoons)/.test(normalizedMeasure)) {
    return { quantity: amount * 15, unit: 'milliliter' };
  }
  if (/(tsp|teaspoon|teaspoons)/.test(normalizedMeasure)) {
    return { quantity: amount * 5, unit: 'milliliter' };
  }
  if (/(cup|cups)/.test(normalizedMeasure)) {
    if (unit === 'milliliter') {
      return { quantity: amount * 240, unit: 'milliliter' };
    }
    return { quantity: amount * 120, unit: 'gram' };
  }
  if (/(pound|lb)/.test(normalizedMeasure)) {
    return { quantity: amount * 454, unit: 'gram' };
  }
  if (/(ounce|oz)/.test(normalizedMeasure)) {
    return { quantity: amount * 28.35, unit: 'gram' };
  }
  if (/(kg|kilogram)/.test(normalizedMeasure)) {
    return { quantity: amount * 1000, unit: 'gram' };
  }
  if (/(g|gram)/.test(normalizedMeasure)) {
    return { quantity: amount, unit: 'gram' };
  }
  if (/(ml|milliliter|millilitre)/.test(normalizedMeasure)) {
    return { quantity: amount, unit: 'milliliter' };
  }

  if (/(water|milk|oil|juice|vinegar|stock|broth|sauce|syrup|cream|wine|coffee|tea|coconut milk)/.test(normalizedLabel)) {
    return { quantity: amount * 100, unit: 'milliliter' };
  }

  return { quantity: amount * 50, unit: 'gram' };
}

function inferIngredientCategory(label: string): string {
  const text = label.toLowerCase();
  if (/(tomato|cucumber|onion|lettuce|pepper|spinach|broccoli|carrot|fruit|apple|banana|lemon|lime|mushroom|potato|corn|beans|peas|garlic|celery|parsley|cilantro|mint|basil|ginger|avocado)/.test(text)) return 'produce';
  if (/(chicken|beef|pork|lamb|turkey|fish|salmon|tuna|shrimp|prawn|egg|lentil|tofu|chickpea|beans|beef|ham|bacon)/.test(text)) return 'protein';
  if (/(rice|oat|quinoa|bread|pasta|flour|noodle|couscous|tortilla|cereal|semolina)/.test(text)) return 'grains';
  if (/(milk|cheese|yogurt|butter|cream|ghee|paneer|curd)/.test(text)) return 'dairy';
  if (/(oil|salt|pepper|spice|sauce|vinegar|stock|broth|sugar|honey|maple|ketchup|mustard|soy sauce)/.test(text)) return 'pantry';
  return 'other';
}

function generateIngredientNutrition(label: string) {
  const category = inferIngredientCategory(label);
  const seed = label.toLowerCase();
  const micronutrients = {
    vitamin_d: seededInt(`${seed}-vd`, 0, 18),
    vitamin_b12: seededInt(`${seed}-vb12`, 0, 18),
    iron: seededInt(`${seed}-iron`, 0, 18),
    magnesium: seededInt(`${seed}-mag`, 0, 18),
    potassium: seededInt(`${seed}-k`, 0, 18),
  };

  const ranges = {
    produce: { calories: [12, 85], carbs: [2, 18], protein: [0, 4], fats: [0, 2] },
    protein: { calories: [90, 260], carbs: [0, 10], protein: [12, 42], fats: [1, 18] },
    grains: { calories: [120, 390], carbs: [18, 86], protein: [2, 16], fats: [1, 10] },
    dairy: { calories: [45, 220], carbs: [1, 18], protein: [3, 18], fats: [1, 16] },
    pantry: { calories: [20, 220], carbs: [0, 28], protein: [0, 4], fats: [0, 18] },
    other: { calories: [20, 180], carbs: [0, 20], protein: [0, 8], fats: [0, 12] },
  } as const;

  const selected = ranges[category as keyof typeof ranges] || ranges.other;

  return {
    calories: seededInt(`${seed}-calories`, selected.calories[0], selected.calories[1]),
    carbs: seededInt(`${seed}-carbs`, selected.carbs[0], selected.carbs[1]),
    protein: seededInt(`${seed}-protein`, selected.protein[0], selected.protein[1]),
    fats: seededInt(`${seed}-fats`, selected.fats[0], selected.fats[1]),
    micronutrients,
  };
}

function deriveDietaryTags(recipeTitle: string, category: string, ingredientLabels: string[], apiTags: string | null): string[] {
  const detected = new Set<string>();
  const text = `${recipeTitle} ${category} ${ingredientLabels.join(' ')}`.toLowerCase();

  const hasMeat = /(beef|chicken|pork|lamb|turkey|bacon|ham|pepperoni|sausage)/.test(text);
  const hasFish = /(fish|salmon|tuna|anchovy|shrimp|prawn|cod|mackerel|trout)/.test(text);
  const hasDairy = /(milk|cheese|yogurt|butter|cream|ghee|paneer|curd)/.test(text);
  const hasEgg = /\begg\b/.test(text);
  const hasGluten = /(flour|bread|pasta|wheat|noodle|couscous|tortilla|crust|biscuit|cake|bun)/.test(text);
  const hasPlantBasedProtein = /(tofu|lentil|chickpea|beans|quinoa|edamame|tempeh)/.test(text);

  if (!hasMeat && !hasFish) detected.add('vegetarian');
  if (!hasMeat && !hasFish && !hasDairy && !hasEgg) detected.add('vegan');
  if (!hasGluten) detected.add('gluten-free');
  if (!hasDairy) detected.add('dairy-free');
  if (hasFish && !hasMeat) detected.add('pescatarian');
  if (hasPlantBasedProtein || (!hasMeat && !hasFish && hasDairy)) detected.add('high-protein');
  if (!hasGluten && !hasDairy && !hasMeat && !hasFish) detected.add('whole30');

  if (apiTags) {
    for (const tag of apiTags.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean)) {
      if (supportedDietaryTags.includes(tag)) {
        detected.add(tag);
      }
    }
  }

  return Array.from(detected).slice(0, 4);
}

function buildPreparationSteps(instructions: string, ingredientLabels: string[]) {
  const sentences = splitSentences(instructions);
  const chunks: string[][] = [];
  const chunkSize = Math.max(1, Math.ceil(Math.max(sentences.length, 1) / 4));

  for (let index = 0; index < Math.max(sentences.length, 4); index += chunkSize) {
    chunks.push(sentences.slice(index, index + chunkSize));
  }

  if (chunks.length === 0) {
    chunks.push([instructions.trim() || 'Combine ingredients and cook until ready.']);
  }

  return chunks.slice(0, 4).map((chunk, index) => {
    const stepDescription = chunk.join(' ').trim() || 'Continue cooking according to the recipe instructions.';
    const stepIngredientLabels = ingredientLabels.slice(index * 2, index * 2 + 3);
    return {
      step: `Step ${index + 1}`,
      description: stepDescription,
      ingredients: stepIngredientLabels,
    };
  });
}

function normalizeIngredientMeasureToDetails(label: string, measure: string, ingredientEntity: ImportedIngredient) {
  const { quantity, unit } = inferQuantity(label, measure);
  return {
    id: ingredientEntity.id,
    label,
    quantity: Number(quantity.toFixed(1)),
    unit,
  };
}

async function fetchJson<T>(url: string, retries = 4): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.status === 429) {
        lastError = new Error(`Rate limited (429) for ${url}`);
        if (attempt < retries - 1) {
          await sleep(750 * (attempt + 1));
          continue;
        }
        throw lastError;
      }
      if (!response.ok) {
        throw new Error(`Request failed (${response.status}) for ${url}`);
      }
      return response.json() as Promise<T>;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < retries - 1) {
        await sleep(750 * (attempt + 1));
        continue;
      }
    }
  }

  throw lastError || new Error(`Request failed for ${url}`);
}

async function loadAllIngredients(): Promise<Array<{ label: string }>> {
  const payload = await fetchJson<{ meals: Array<{ strIngredient?: string }> }>(`${THEMEALDB_API}/list.php?i=list`);
  return (payload.meals || [])
    .map((item) => normalizeLabel(item.strIngredient || ''))
    .filter(Boolean)
    .map((label) => ({ label }));
}

async function loadAllMeals(): Promise<TheMealDbMealStub[]> {
  const categories = await fetchJson<{ categories: TheMealDbCategory[] }>(`${THEMEALDB_API}/categories.php`);
  const mealIds = new Map<string, TheMealDbMealStub>();

  for (const category of categories.categories || []) {
    const filtered = await fetchJson<{ meals: TheMealDbMealStub[] }>(`${THEMEALDB_API}/filter.php?c=${encodeURIComponent(category.strCategory)}`);
    for (const meal of filtered.meals || []) {
      if (!mealIds.has(meal.idMeal)) {
        mealIds.set(meal.idMeal, meal);
      }
    }
  }

  return Array.from(mealIds.values());
}

async function loadMealDetails(ids: string[]) {
  const results: TheMealDbLookupResult['meals'] = [];
  for (const id of ids) {
    const detail = await fetchJson<TheMealDbLookupResult>(`${THEMEALDB_API}/lookup.php?i=${id}`);
    if (detail.meals?.[0]) {
      results.push(detail.meals[0]);
    }
    await sleep(175);
  }
  return results;
}

async function seed(db: DataSource) {
  const ingredientRepo = db.getRepository(Ingredient);
  const recipeRepo = db.getRepository(Recipe);

  await db.query('ALTER TABLE recipes ADD COLUMN IF NOT EXISTS ingredient_details jsonb');
  await db.query('TRUNCATE TABLE recipe_ingredients, recipes, ingredients RESTART IDENTITY CASCADE');

  const ingredientIndex = new Map<string, ImportedIngredient>();

  const ingredientEntries = await loadAllIngredients();
  const ingredientEntities: Ingredient[] = [];
  for (const entry of ingredientEntries) {
    const nutrition = generateIngredientNutrition(entry.label);
    const entity = ingredientRepo.create({
      label: entry.label,
      unit: inferUnit(entry.label, ''),
      quantity: 100,
      category: inferIngredientCategory(entry.label),
      nutrition,
    });
    ingredientEntities.push(entity);
  }
  const savedIngredients = await ingredientRepo.save(ingredientEntities);
  for (const ingredient of savedIngredients) {
    ingredientIndex.set(ingredient.label.toLowerCase(), ingredient as ImportedIngredient);
  }

  const mealStubs = await loadAllMeals();
  const selectedMealIds = mealStubs.slice(0, 520).map((meal) => meal.idMeal);
  const mealDetails = await loadMealDetails(selectedMealIds);

  for (const detail of mealDetails) {
    const ingredientDetails: Array<{ id: number; label: string; quantity: number; unit: string }> = [];
    const ingredientEntitiesForRecipe: ImportedIngredient[] = [];
    const ingredientLabels: string[] = [];

    for (let index = 1; index <= 20; index += 1) {
      const rawLabel = normalizeLabel((detail as any)[`strIngredient${index}`] || '');
      if (!rawLabel) continue;

      const rawMeasure = normalizeLabel((detail as any)[`strMeasure${index}`] || '');
      const labelKey = rawLabel.toLowerCase();
      let ingredientEntity = ingredientIndex.get(labelKey);

      if (!ingredientEntity) {
        const created = await ingredientRepo.save(ingredientRepo.create({
          label: rawLabel,
          unit: inferUnit(rawLabel, rawMeasure),
          quantity: 100,
          category: inferIngredientCategory(rawLabel),
          nutrition: generateIngredientNutrition(rawLabel),
        }));
        ingredientEntity = created as ImportedIngredient;
        ingredientIndex.set(labelKey, ingredientEntity);
      }

      ingredientEntitiesForRecipe.push(ingredientEntity);
      ingredientLabels.push(rawLabel);
      ingredientDetails.push(normalizeIngredientMeasureToDetails(rawLabel, rawMeasure, ingredientEntity));
    }

    const preparation = buildPreparationSteps(detail.strInstructions || '', ingredientLabels);
    const dietaryTags = deriveDietaryTags(detail.strMeal, detail.strCategory, ingredientLabels, detail.strTags || null);
    const mealType = inferMealType({ strMeal: detail.strMeal, strCategory: detail.strCategory, strArea: detail.strArea });
    const difficulty = inferDifficulty(ingredientLabels.length, splitSentences(detail.strInstructions || '').length);
    const time = inferTime(ingredientLabels.length, splitSentences(detail.strInstructions || '').length);
    const servings = clamp(seededInt(detail.idMeal, 2, 4), 2, 4);

    const nutritionTotals = ingredientDetails.reduce(
      (acc, ingredientDetail) => {
        const baseIngredient = ingredientIndex.get(ingredientDetail.label.toLowerCase());
        if (!baseIngredient) return acc;
        const factor = ingredientDetail.quantity / (baseIngredient.quantity || 100);
        acc.calories += (baseIngredient.nutrition?.calories || 0) * factor;
        acc.protein += (baseIngredient.nutrition?.protein || 0) * factor;
        acc.carbs += (baseIngredient.nutrition?.carbs || 0) * factor;
        acc.fats += (baseIngredient.nutrition?.fats || 0) * factor;
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fats: 0 },
    );

    const recipe = recipeRepo.create({
      title: detail.strMeal,
      cuisine: detail.strArea || detail.strCategory || 'International',
      meal: mealType,
      servings,
      summary: `${detail.strMeal} is a real ${detail.strArea || 'international'} ${detail.strCategory || 'recipe'} from TheMealDB.`,
      time,
      difficulty_level: difficulty,
      dietary_tags: dietaryTags.length > 0 ? dietaryTags : ['vegetarian'],
      source: detail.strSource || `${THEMEALDB_API}/lookup.php?i=${detail.idMeal}`,
      img: detail.strMealThumb || '',
      preparation,
      ingredient_details: ingredientDetails,
      nutrition_summary: {
        calories: Number((nutritionTotals.calories / servings).toFixed(1)),
        protein: Number((nutritionTotals.protein / servings).toFixed(1)),
        carbs: Number((nutritionTotals.carbs / servings).toFixed(1)),
        fats: Number((nutritionTotals.fats / servings).toFixed(1)),
        micronutrients: {
          vitamin_d: seededInt(`${detail.idMeal}-vd`, 0, 80),
          vitamin_b12: seededInt(`${detail.idMeal}-vb12`, 0, 80),
          iron: seededInt(`${detail.idMeal}-iron`, 0, 80),
        },
      },
      glycemic_index: seededInt(`${detail.idMeal}-gi`, 20, 80),
      antioxidant_profile: {
        polyphenols: ['low', 'medium', 'high'][seededInt(`${detail.idMeal}-poly`, 0, 2)],
        flavonoids: ['low', 'medium', 'high'][seededInt(`${detail.idMeal}-flav`, 0, 2)],
        carotenoids: ['low', 'medium', 'high'][seededInt(`${detail.idMeal}-car`, 0, 2)],
      },
      nutrient_density_score: Number((seededInt(`${detail.idMeal}-nds`, 50, 98) / 10).toFixed(1)),
      processing_level: 'minimally processed',
      environmental_impact: {
        carbon_footprint: ['low', 'medium', 'high'][seededInt(`${detail.idMeal}-carbon`, 0, 2)],
        water_usage: ['low', 'medium', 'high'][seededInt(`${detail.idMeal}-water`, 0, 2)],
      },
      satiety_index: seededInt(`${detail.idMeal}-satiety`, 40, 95),
      embedding: null,
    });

    const savedRecipe = await recipeRepo.save(recipe);
    if (ingredientEntitiesForRecipe.length > 0) {
      const uniqueIngredientIds = Array.from(new Set(ingredientEntitiesForRecipe.map((ingredient) => ingredient.id)));
      await recipeRepo
        .createQueryBuilder()
        .relation(Recipe, 'ingredients')
        .of(savedRecipe.id)
        .add(uniqueIngredientIds);
    }
  }

  const finalIngredients = await ingredientRepo.count();
  const finalRecipes = await recipeRepo.count();
  const linksResult = await db.query('SELECT COUNT(*)::int AS count FROM recipe_ingredients');
  const recipeIngredientLinks = Number(linksResult?.[0]?.count || 0);
  // eslint-disable-next-line no-console
  console.log(`Seed complete. ingredients=${finalIngredients}, recipes=${finalRecipes}, recipe_ingredients=${recipeIngredientLinks}`);
}

void dataSource.initialize()
  .then((db) => seed(db))
  .then(() => dataSource.destroy())
  .catch(async (err) => {
    // eslint-disable-next-line no-console
    console.error('Seed failed', err);
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
    process.exit(1);
  });

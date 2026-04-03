const assert = require('node:assert/strict');
const { MealPlannerService } = require('../dist/meal/meal-planner.service');
const { RecipeService } = require('../dist/recipe/recipe.service');

(async () => {
  const mealPlanRepository = {
    create: (value) => value,
    save: async (value) => ({ ...value, id: 55, meals: value.meals || [] }),
    findOne: async () => null,
    find: async () => [],
  };
  const mealRepository = {
    create: (value) => value,
    save: async (value) => (Array.isArray(value) ? value : { ...value, id: 99 }),
  };
  const recipeService = {
    searchRecipes: async () => ([
      {
        id: 1,
        title: 'Tomato Pasta',
        cuisine: 'Italian',
        summary: 'Simple meal',
        servings: 1,
        dietary_tags: ['vegetarian'],
        ingredients: [{ label: 'tomato', quantity: 100, unit: 'gram' }],
      },
    ]),
  };
  const ingredientService = {
    findByLabels: async () => ([{ label: 'tomato', quantity: 100, nutrition: { calories: 20, protein: 1, carbs: 4, fats: 0 } }]),
  };
  const userService = {
    getUserPreferences: async () => ({
      dietary_restrictions: ['vegetarian'],
      allergies: ['peanut'],
      disliked_ingredients: [],
      cuisine_preferences: ['Italian'],
      calorie_target: 2000,
      macronutrient_targets: { protein: 110, carbs: 220, fats: 65 },
      meals_per_day: 2,
      preferred_meal_times: { breakfast: '2026-04-01T08:00:00.000Z', lunch: '2026-04-01T12:30:00.000Z' },
      timezone: 'UTC',
    }),
    getUserPreferenceHistory: async () => ([]),
  };
  const healthService = {
    getHealthProfile: async () => ({ activity_level: 'moderate' }),
    getFitnessGoals: async () => ([{ goal_type: 'general_fitness' }]),
    getFitnessAssessment: async () => ({ weekly_activity_days: 3 }),
    getDietaryPreferences: async () => ([{ preferences: ['vegetarian'], restrictions: ['vegetarian'] }]),
  };

  const planner = new MealPlannerService(
    mealPlanRepository,
    mealRepository,
    recipeService,
    ingredientService,
    userService,
    healthService,
  );

  planner.groq = {
    chat: {
      completions: {
        create: (() => {
          const responses = [
            { choices: [{ message: { content: '{"calories":1900,"macros":{"protein":120,"carbs":210,"fats":60}}' } }] },
            { choices: [{ message: { content: '[{"meal_type":"breakfast","name":"Breakfast","time":"2026-04-01T08:00:00.000Z"},{"meal_type":"lunch","name":"Lunch","time":"2026-04-01T12:30:00.000Z"}]' } }] },
          ];
          let index = 0;
          return async () => responses[index++] || responses[responses.length - 1];
        })(),
      },
    },
  };
  planner.calculateNutritionViaFunctionCalling = async (ingredients, servings) => planner.calculateNutrition(ingredients, servings);

  const generated = await planner.generateMealPlan({ userId: 7, duration: 'daily', date: '2026-04-01', mealsPerDay: 2 });
  assert.equal(generated.steps_used.length, 3);
  assert.equal(generated.plan.id, 55);

  const versionMeals = [
    { id: 300, name: 'Old breakfast', meal_type: 'breakfast', scheduled_time: new Date('2026-04-01T08:00:00.000Z'), recipes: [], nutrition: { calories: 500, protein: 30, carbs: 50, fats: 20 }, alternatives: [] },
  ];
  mealPlanRepository.findOne = async ({ where }) => {
    if (where.id === 11) return { id: 11, user_id: 7, date: '2026-04-01', duration: 'daily', created_at: new Date('2026-04-01T10:00:00.000Z') };
    if (where.id === 6) return { id: 6, user_id: 7, date: '2026-04-01', duration: 'daily', meals: versionMeals, shopping_list: { produce: [] } };
    return null;
  };
  mealPlanRepository.save = async (value) => ({ ...value, id: 77, meals: value.meals || [] });
  const restored = await planner.restorePlanVersion(11, 6);
  assert.equal(restored.restored_to, 77);

  const listPlan = {
    id: 11,
    meals: [{ recipes: [{ ingredients: [{ label: 'tomato', quantity: 200, unit: 'gram' }, { label: 'milk', quantity: 100, unit: 'milliliter' }] }] }],
    shopping_list: null,
  };
  mealPlanRepository.findOne = async () => listPlan;
  mealPlanRepository.save = async (value) => value;

  const shopping = await planner.generateShoppingList(11);
  assert.deepEqual(shopping.categories.produce, [{ item: 'tomato', quantity: 200, unit: 'g' }]);
  assert.deepEqual(shopping.categories.dairy, [{ item: 'milk', quantity: 100, unit: 'ml' }]);

  mealPlanRepository.findOne = async () => ({ id: 11, shopping_list: shopping.categories });
  const updated = await planner.updateShoppingList(11, { category: 'produce', item: 'tomato', quantity: 250 });
  assert.equal(updated.categories.produce[0].quantity, 250);

  const removed = await planner.updateShoppingList(11, { category: 'produce', item: 'tomato', remove: true });
  assert.equal(removed.categories.produce.length, 0);

  const nutrition = await planner.calculateNutrition([{ name: 'tomato', quantity: 200, unit: 'gram' }], 2);
  assert.equal(nutrition.calories, 20);

  mealPlanRepository.find = async () => ([
    { user_id: 7, date: '2026-04-01', created_at: new Date('2026-04-01T09:00:00.000Z'), meals: [{ nutrition: { calories: 1900 } }] },
    { user_id: 7, date: '2026-04-02', created_at: new Date('2026-04-02T09:00:00.000Z'), meals: [{ nutrition: { calories: 2100 } }] },
  ]);
  const trends = await planner.getNutritionTrends(7);
  assert.equal(Array.isArray(trends.daily), true);
  assert.equal(trends.daily.length, 2);

  mealPlanRepository.findOne = async () => ({
    id: 88,
    user_id: 7,
    duration: 'daily',
    date: '2026-04-02',
    meals: [{ nutrition: { calories: 2000, protein: 100, carbs: 200, fats: 70 } }],
  });
  const summary = await planner.getNutritionSummary(88, 7);
  assert.equal(typeof summary.summary, 'string');

  const recipeRepo = {
    find: async () => ([
      { id: 1, title: 'Tomato Pasta', cuisine: 'Italian', summary: 'Tomato rich', ingredients: [], embedding: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { id: 2, title: 'Chicken Bowl', cuisine: 'Asian', summary: 'Chicken bowl', ingredients: [], embedding: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    ]),
    findOne: async () => null,
    create: (value) => value,
    save: async (value) => value,
    createQueryBuilder: () => ({})
  };
  const ingredientRepo = {
    find: async () => [],
  };
  const reviewRepo = {
    find: async () => [],
    findOne: async () => null,
    create: (value) => value,
    save: async (value) => value,
  };
  const recipe = new RecipeService(recipeRepo, ingredientRepo, reviewRepo);
  const created = await recipe.create({ title: 'Mediterranean Bowl', cuisine: 'Mediterranean', summary: 'Fresh meal', dietary_tags: ['vegetarian'] });
  assert.equal(created.embedding.length, 16);
  const ranked = await recipe.ragSearch('tomato italian', 2);
  assert.equal(ranked.length, 2);
  assert.ok(ranked[0].relevance_score >= ranked[1].relevance_score);

  console.log('nutrition smoke tests passed');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

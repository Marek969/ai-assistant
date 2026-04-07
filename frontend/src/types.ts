export type Priority = 'high' | 'medium' | 'low';

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface TwoFactorChallenge {
  requires_2fa: true;
  message: string;
}

export type LoginResponse = AuthTokens | TwoFactorChallenge;

export interface HealthProfile {
  age?: number;
  gender?: string;
  height_cm?: number;
  weight_kg?: number;
  occupation_type?: string;
  activity_level?: string;
}

export interface FitnessGoal {
  goal_type: string;
  target_weight_kg?: number;
  target_activity_level?: string;
}

export interface FitnessAssessment {
  weekly_activity_days?: number;
  exercise_types?: string[];
  session_duration?: string;
  fitness_level?: string;
  preferred_environment?: string;
  preferred_time?: string;
  endurance_minutes?: number;
  pushups_count?: number;
  squats_count?: number;
}

export interface DietaryPreference {
  preferences: string[];
  restrictions: string[];
}

export interface ProgressPoint {
  date: string;
  weight?: number;
  bmi?: number;
  score?: number;
  days?: number;
}

export interface ProgressChartResponse {
  weight_data: ProgressPoint[];
  wellness_score_data: ProgressPoint[];
  activity_data: ProgressPoint[];
}

export interface SummaryResponse {
  period: string;
  activity_days: number;
  wellness_score_change: number;
  weight_change: number;
  current_weight: number;
  current_wellness_score: number;
  goals_progress: Array<{
    goal_type: string;
    target_weight: number;
    current_weight: number;
    progress_percentage: number;
  }>;
}

export interface AIInsight {
  id: number;
  content: string;
  priority: Priority;
  created_at: string;
}

export interface AssistantChartSpec {
  type: 'line' | 'bar' | 'pie';
  title: string;
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    borderColor?: string;
    backgroundColor?: string | string[];
    fill?: boolean;
  }>;
  description?: string;
}

export interface AssistantMessageEntry {
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
  topic?: string;
  chart?: AssistantChartSpec | null;
}

export interface AssistantSessionResponse {
  sessionId: string;
  reply: string;
  topic: string;
  responseMode: 'concise' | 'detailed';
  summary: string | null;
  suggestions: string[];
  chart: AssistantChartSpec | null;
  messages: AssistantMessageEntry[];
  notice?: {
    code: string;
    message: string;
  } | null;
}

export interface UserPreferences {
  data_consent_given: boolean;
  use_for_ai_insights: boolean;
  use_for_analytics: boolean;
  share_anonymized_data: boolean;
  public_profile_visible: boolean;
  email_notifications_enabled: boolean;
  notify_milestones: boolean;
  notify_weekly_summary: boolean;
  notify_reminders: boolean;
  notification_frequency: 'daily' | 'weekly' | 'monthly';
  dietary_restrictions?: string[];
  allergies?: string[];
  disliked_ingredients?: string[];
  cuisine_preferences?: string[];
  calorie_target?: number;
  macronutrient_targets?: {
    protein: number;
    carbs: number;
    fats: number;
  };
  meals_per_day?: number;
  preferred_meal_times?: Record<string, string>;
  timezone?: string;
}

export interface NutritionTotals {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

export interface PlannerMeal {
  id: number;
  name: string;
  meal_type: string;
  scheduled_time: string;
  alternatives?: number[];
  recipes?: Array<{ id?: number; title: string }>;
  alternatives_expanded?: Array<{ id: number; title: string }>;
  nutrition?: NutritionTotals;
}

export interface PlannerMealPlan {
  id: number;
  duration: 'daily' | 'weekly';
  date: string;
  version: string;
  meals: PlannerMeal[];
}

export interface ShoppingListResponse {
  meal_plan_id: number;
  categories: Record<string, Array<{ item: string; quantity: number; unit: string }>>;
}

export interface NutritionTrendPoint {
  date: string;
  calories: number;
  targetCalories: number;
  delta: number;
}

export interface NutritionTrendsResponse {
  targetCalories: number;
  daily: NutritionTrendPoint[];
  weekly: NutritionTrendPoint[];
  monthly: NutritionTrendPoint[];
  weeklySummary: {
    days: number;
    totalDelta: number;
    avgDelta: number;
    deficitDays: number;
    surplusDays: number;
  };
  monthlySummary: {
    days: number;
    totalDelta: number;
    avgDelta: number;
    deficitDays: number;
    surplusDays: number;
  };
}

export interface NutritionSummaryResponse {
  totals: {
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
  };
  target: number;
  delta: number;
  summary: string;
  suggestions: string[];
  concerns: string[];
  achievements: string[];
  micronutrients?: {
    vitamin_d: number;
    vitamin_b12: number;
    iron: number;
    magnesium: number;
    potassium: number;
  };
  recommendedMicronutrients?: {
    vitamin_d: number;
    vitamin_b12: number;
    iron: number;
    magnesium: number;
    potassium: number;
  };
  micronutrientCoverage?: {
    percentage: number;
    deficiencies: string[];
  };
}

export interface RecipeSearchIngredient {
  id: number;
  label: string;
  unit: string;
  quantity: number;
}

export interface RecipeSearchResult {
  id: number;
  title: string;
  cuisine: string;
  meal: string;
  servings: number;
  ingredients: RecipeSearchIngredient[];
  summary: string;
  time: number;
  difficulty_level: string;
  dietary_tags: string[];
  nutrition_summary?: {
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    micronutrients?: {
      vitamin_d?: number;
      vitamin_b12?: number;
      iron?: number;
      magnesium?: number;
      potassium?: number;
    };
  };
  avg_rating?: number;
  review_count?: number;
  community_verified?: boolean;
}

export interface RecipePreparationStep {
  step: string;
  description: string;
  ingredients: string[];
}

export interface RecipeDetail extends RecipeSearchResult {
  source: string;
  img: string;
  preparation: RecipePreparationStep[];
  ingredient_details?: Array<{
    id: number;
    label: string;
    quantity: number;
    unit: string;
  }>;
  glycemic_index?: number;
  nutrient_density_score?: number;
  satiety_index?: number;
}

export interface RecipeReview {
  id: number;
  recipe_id: number;
  user_id: number;
  rating: number;
  comment: string;
  approved: boolean;
  created_at: string;
}

export interface IngredientCatalogItem {
  id: number;
  label: string;
  unit: string;
  quantity: number;
  category: string;
}

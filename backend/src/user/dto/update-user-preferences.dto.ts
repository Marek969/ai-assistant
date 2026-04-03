import { IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';

export class UpdateUserPreferencesDto {
  @IsOptional()
  @IsBoolean()
  data_consent_given?: boolean;

  @IsOptional()
  @IsBoolean()
  use_for_ai_insights?: boolean;

  @IsOptional()
  @IsBoolean()
  use_for_analytics?: boolean;

  @IsOptional()
  @IsBoolean()
  share_anonymized_data?: boolean;

  @IsOptional()
  @IsBoolean()
  public_profile_visible?: boolean;

  @IsOptional()
  @IsBoolean()
  email_notifications_enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  notify_milestones?: boolean;

  @IsOptional()
  @IsBoolean()
  notify_weekly_summary?: boolean;

  @IsOptional()
  @IsBoolean()
  notify_reminders?: boolean;

  @IsOptional()
  @IsIn(['daily', 'weekly', 'monthly'])
  notification_frequency?: 'daily' | 'weekly' | 'monthly';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  dietary_restrictions?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allergies?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  disliked_ingredients?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cuisine_preferences?: string[];

  @IsOptional()
  @IsInt()
  @Min(800)
  @Max(7000)
  calorie_target?: number;

  @IsOptional()
  @IsObject()
  macronutrient_targets?: {
    protein: number;
    carbs: number;
    fats: number;
  };

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  meals_per_day?: number;

  @IsOptional()
  @IsObject()
  preferred_meal_times?: Record<string, string>;

  @IsOptional()
  @IsString()
  timezone?: string;
}
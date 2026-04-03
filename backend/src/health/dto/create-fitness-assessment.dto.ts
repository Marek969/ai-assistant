import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateFitnessAssessmentDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7)
  weekly_activity_days?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Transform(({ value }) => Array.isArray(value) ? value : String(value).split(',').map((item) => item.trim()).filter(Boolean))
  exercise_types?: string[];

  @IsOptional()
  @IsString()
  @IsIn(['15-30min', '30-60min', '60+ min'])
  session_duration?: string;

  @IsOptional()
  @IsString()
  @IsIn(['beginner', 'intermediate', 'advanced'])
  fitness_level?: string;

  @IsOptional()
  @IsString()
  @IsIn(['home', 'gym', 'outdoors'])
  preferred_environment?: string;

  @IsOptional()
  @IsString()
  @IsIn(['morning', 'afternoon', 'evening'])
  preferred_time?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  endurance_minutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  pushups_count?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  squats_count?: number;
}
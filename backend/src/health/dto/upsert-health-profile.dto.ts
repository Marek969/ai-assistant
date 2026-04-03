import { IsIn, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class UpsertHealthProfileDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(120)
  age?: number;

  @IsOptional()
  @IsString()
  gender?: string;

  @IsOptional()
  @IsNumber()
  @Min(50)
  @Max(300)
  height_cm?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(500)
  weight_kg?: number;

  @IsOptional()
  @IsString()
  occupation_type?: string;

  @IsOptional()
  @IsString()
  @IsIn(['sedentary', 'light', 'moderate', 'active', 'very_active'])
  activity_level?: string;
}
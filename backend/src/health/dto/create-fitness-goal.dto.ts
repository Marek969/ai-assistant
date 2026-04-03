import { IsIn, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateFitnessGoalDto {
  @IsString()
  @IsIn(['weight_loss', 'muscle_gain', 'general_fitness'])
  goal_type: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(500)
  target_weight_kg?: number;

  @IsOptional()
  @IsString()
  @IsIn(['sedentary', 'light', 'moderate', 'active', 'very_active'])
  target_activity_level?: string;
}
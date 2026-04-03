import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString } from 'class-validator';

export class CreateDietaryPreferenceDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Transform(({ value }) => Array.isArray(value) ? value : String(value || '').split(',').map((item) => item.trim()).filter(Boolean))
  preferences?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Transform(({ value }) => Array.isArray(value) ? value : String(value || '').split(',').map((item) => item.trim()).filter(Boolean))
  restrictions?: string[];
}
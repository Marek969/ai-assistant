import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ChatAssistantDto {
  @IsString()
  @MaxLength(3000)
  message: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  sessionId?: string;

  @IsOptional()
  @IsIn(['concise', 'detailed'])
  responseMode?: 'concise' | 'detailed';
}
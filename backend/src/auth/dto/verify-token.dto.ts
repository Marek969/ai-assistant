import { IsString, MinLength } from 'class-validator';

export class VerifyTokenDto {
  @IsString()
  @MinLength(6)
  token: string;
}
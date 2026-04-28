import { IsArray, IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

export class SaveOnboardingDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsIn(['buy', 'rent'])
  housingIntent: 'buy' | 'rent';

  @IsBoolean()
  isStudent: boolean;

  @IsString()
  @IsOptional()
  university?: string;

  @IsArray()
  @IsString({ each: true })
  preferences: string[];
}

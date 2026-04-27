import { IsArray, IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

export class SaveOnboardingDto {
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

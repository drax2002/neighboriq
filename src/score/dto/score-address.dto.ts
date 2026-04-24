import { IsString, MinLength } from 'class-validator';

export class ScoreAddressDto {
  @IsString()
  @MinLength(5)
  address: string;
}

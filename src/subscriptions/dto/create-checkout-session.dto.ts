import { IsString } from 'class-validator';

export class CreateCheckoutSessionDto {
  @IsString()
  successUrl: string;

  @IsString()
  cancelUrl: string;
}

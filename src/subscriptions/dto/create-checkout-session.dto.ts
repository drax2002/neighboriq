import { IsUrl } from 'class-validator';

export class CreateCheckoutSessionDto {
  @IsUrl()
  successUrl: string;

  @IsUrl()
  cancelUrl: string;
}

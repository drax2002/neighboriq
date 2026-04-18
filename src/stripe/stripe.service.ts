import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';

const getRequiredEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

@Injectable()
export class StripeService {
  readonly client: Stripe;

  constructor() {
    this.client = new Stripe(getRequiredEnv('STRIPE_SECRET_KEY'), {
      apiVersion: '2025-08-27.basil',
    });
  }

  getCheckoutPriceId(): string {
    return getRequiredEnv('STRIPE_SUBSCRIPTION_PRICE_ID');
  }
}

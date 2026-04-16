import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Stripe from 'stripe';
import { StripeService } from '../stripe/stripe.service';
import { SubscriptionService } from '../subscriptions/subscription.service';
import { User } from '../users/entities/user.entity';

const getRequiredEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

@Injectable()
export class WebhookService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly stripeService: StripeService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  async handleStripeWebhook(params: { rawBody?: Buffer; signature?: string }) {
    const { rawBody, signature } = params;

    if (!rawBody || !signature) {
      throw new BadRequestException('Missing Stripe webhook signature');
    }

    let event: Stripe.Event;

    try {
      event = this.stripeService.client.webhooks.constructEvent(
        rawBody,
        signature,
        getRequiredEnv('STRIPE_WEBHOOK_SECRET'),
      );
    } catch {
      throw new BadRequestException('Invalid Stripe webhook signature');
    }

    switch (event.type) {
      case 'checkout.session.completed':
        await this.handleCheckoutCompleted(event.data.object);
        break;
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await this.subscriptionService.upsertFromStripeSubscription(
          event.data.object,
        );
        break;
      case 'invoice.payment_failed':
        await this.handleInvoicePaymentFailed(event.data.object);
        break;
      default:
        break;
    }

    return { received: true };
  }

  private async handleCheckoutCompleted(session: Stripe.Checkout.Session) {
    const stripeCustomerId = this.getExpandableId(session.customer);
    const stripeSubscriptionId = this.getExpandableId(session.subscription);

    if (!stripeCustomerId || !stripeSubscriptionId) {
      return;
    }

    const userId = session.metadata?.userId
      ? Number(session.metadata.userId)
      : null;

    if (userId) {
      await this.usersRepository.update({ id: userId }, { stripeCustomerId });
    }

    const stripeSubscription =
      await this.stripeService.client.subscriptions.retrieve(
        stripeSubscriptionId,
      );

    await this.subscriptionService.upsertFromStripeSubscription(
      stripeSubscription,
    );
  }

  private async handleInvoicePaymentFailed(invoice: Stripe.Invoice) {
    const stripeSubscriptionId = this.getExpandableId(
      (
        invoice as Stripe.Invoice & {
          subscription?: string | Stripe.Subscription | null;
        }
      ).subscription ?? null,
    );

    if (!stripeSubscriptionId) {
      return;
    }

    const stripeSubscription =
      await this.stripeService.client.subscriptions.retrieve(
        stripeSubscriptionId,
      );

    await this.subscriptionService.upsertFromStripeSubscription(
      stripeSubscription,
    );
  }

  private getExpandableId(
    value:
      | string
      | Stripe.Customer
      | Stripe.Subscription
      | Stripe.DeletedCustomer
      | null,
  ): string | null {
    if (!value) {
      return null;
    }

    return typeof value === 'string' ? value : value.id;
  }
}

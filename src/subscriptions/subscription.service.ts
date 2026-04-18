import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Stripe from 'stripe';
import { StripeService } from '../stripe/stripe.service';
import { User } from '../users/entities/user.entity';
import { CreateCheckoutSessionDto } from './dto/create-checkout-session.dto';
import { Subscription } from './entities/subscription.entity';

@Injectable()
export class SubscriptionService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Subscription)
    private readonly subscriptionsRepository: Repository<Subscription>,
    private readonly stripeService: StripeService,
  ) {}

  async createCheckoutSession(userId: number, dto: CreateCheckoutSessionDto) {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    let stripeCustomerId = user.stripeCustomerId;

    if (!stripeCustomerId) {
      const customer = await this.stripeService.client.customers.create({
        email: user.email,
        metadata: {
          userId: String(user.id),
        },
      });

      stripeCustomerId = customer.id;
      user.stripeCustomerId = stripeCustomerId;
      await this.usersRepository.save(user);
    }

    const session = await this.stripeService.client.checkout.sessions.create({
      mode: 'subscription',
      customer: stripeCustomerId,
      line_items: [
        {
          price: this.stripeService.getCheckoutPriceId(),
          quantity: 1,
        },
      ],
      success_url: dto.successUrl,
      cancel_url: dto.cancelUrl,
      metadata: {
        userId: String(user.id),
      },
    });

    if (!session.url) {
      throw new BadRequestException('Stripe checkout session missing URL');
    }

    return { sessionUrl: session.url };
  }

  async getStatus(userId: number) {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.stripeCustomerId) {
      return { subscription: null };
    }

    const subscription = await this.subscriptionsRepository.findOne({
      where: { stripeCustomerId: user.stripeCustomerId },
      order: { updatedAt: 'DESC' },
    });

    return { subscription };
  }

  async cancel(userId: number) {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user?.stripeCustomerId) {
      throw new NotFoundException('Subscription not found');
    }

    const subscription = await this.subscriptionsRepository.findOne({
      where: { stripeCustomerId: user.stripeCustomerId },
      order: { updatedAt: 'DESC' },
    });

    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    const updatedStripeSubscription =
      await this.stripeService.client.subscriptions.update(
        subscription.stripeSubscriptionId,
        {
          cancel_at_period_end: true,
        },
      );

    await this.upsertFromStripeSubscription(updatedStripeSubscription);

    return { message: 'Subscription will cancel at period end' };
  }

  async upsertFromStripeSubscription(stripeSubscription: Stripe.Subscription) {
    const existing = await this.subscriptionsRepository.findOne({
      where: { stripeSubscriptionId: stripeSubscription.id },
    });

    const entity = existing ?? this.subscriptionsRepository.create();
    entity.stripeCustomerId = this.getStripeCustomerId(
      stripeSubscription.customer,
    );
    entity.stripeSubscriptionId = stripeSubscription.id;
    entity.stripePriceId =
      stripeSubscription.items.data[0]?.price.id ?? entity.stripePriceId ?? '';
    entity.status = stripeSubscription.status;
    entity.currentPeriodEnd = this.getCurrentPeriodEnd(stripeSubscription);
    entity.cancelAtPeriodEnd = stripeSubscription.cancel_at_period_end;

    return this.subscriptionsRepository.save(entity);
  }

  private getStripeCustomerId(
    customer: string | Stripe.Customer | Stripe.DeletedCustomer,
  ): string {
    return typeof customer === 'string' ? customer : customer.id;
  }

  private getCurrentPeriodEnd(subscription: Stripe.Subscription): Date | null {
    const unixTime =
      subscription.items.data[0]?.current_period_end ??
      ('current_period_end' in subscription
        ? (subscription.current_period_end as number | undefined)
        : undefined);

    return unixTime ? new Date(unixTime * 1000) : null;
  }
}

import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StripeService } from '../stripe/stripe.service';
import { SubscriptionService } from '../subscriptions/subscription.service';
import { User } from '../users/entities/user.entity';
import { WebhookService } from './webhook.service';

describe('WebhookService', () => {
  let service: WebhookService;
  let usersRepository: jest.Mocked<Repository<User>>;
  let subscriptionService: {
    upsertFromStripeSubscription: jest.Mock;
  };
  let stripeService: {
    client: {
      webhooks: { constructEvent: jest.Mock };
      subscriptions: { retrieve: jest.Mock };
    };
  };

  beforeEach(async () => {
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';

    const usersRepositoryMock = {
      update: jest.fn(),
    };
    const subscriptionServiceMock = {
      upsertFromStripeSubscription: jest.fn(),
    };
    const stripeServiceMock = {
      client: {
        webhooks: {
          constructEvent: jest.fn(),
        },
        subscriptions: {
          retrieve: jest.fn(),
        },
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WebhookService,
        {
          provide: getRepositoryToken(User),
          useValue: usersRepositoryMock,
        },
        {
          provide: StripeService,
          useValue: stripeServiceMock,
        },
        {
          provide: SubscriptionService,
          useValue: subscriptionServiceMock,
        },
      ],
    }).compile();

    service = module.get(WebhookService);
    usersRepository = module.get(getRepositoryToken(User));
    subscriptionService = module.get(SubscriptionService);
    stripeService = module.get(StripeService);
  });

  it('rejects webhook requests without signature metadata', async () => {
    await expect(
      service.handleStripeWebhook({
        rawBody: undefined,
        signature: undefined,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('syncs checkout.session.completed into the database state', async () => {
    const stripeSubscription = {
      id: 'sub_123',
      customer: 'cus_123',
      status: 'active',
      cancel_at_period_end: false,
      items: {
        data: [
          {
            price: { id: 'price_single_plan' },
            current_period_end: 1_800_000_000,
          },
        ],
      },
    };

    stripeService.client.webhooks.constructEvent.mockReturnValue({
      type: 'checkout.session.completed',
      data: {
        object: {
          customer: 'cus_123',
          subscription: 'sub_123',
          metadata: { userId: '42' },
        },
      },
    });
    stripeService.client.subscriptions.retrieve.mockResolvedValue(
      stripeSubscription,
    );

    const result = await service.handleStripeWebhook({
      rawBody: Buffer.from('payload'),
      signature: 'sig_123',
    });

    expect(result).toEqual({ received: true });
    expect(usersRepository.update).toHaveBeenCalledWith(
      { id: 42 },
      { stripeCustomerId: 'cus_123' },
    );
    expect(subscriptionService.upsertFromStripeSubscription).toHaveBeenCalledWith(
      stripeSubscription,
    );
  });
});

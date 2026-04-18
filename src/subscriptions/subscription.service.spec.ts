import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StripeService } from '../stripe/stripe.service';
import { User } from '../users/entities/user.entity';
import { Subscription } from './entities/subscription.entity';
import { SubscriptionService } from './subscription.service';

describe('SubscriptionService', () => {
  let service: SubscriptionService;
  let usersRepository: jest.Mocked<Repository<User>>;
  let subscriptionsRepository: jest.Mocked<Repository<Subscription>>;
  let stripeService: {
    client: {
      customers: { create: jest.Mock };
      checkout: { sessions: { create: jest.Mock } };
      subscriptions: { update: jest.Mock };
    };
    getCheckoutPriceId: jest.Mock;
  };

  beforeEach(async () => {
    const usersRepositoryMock = {
      findOne: jest.fn(),
      save: jest.fn(),
    };
    const subscriptionsRepositoryMock = {
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(() => new Subscription()),
    };
    const stripeServiceMock = {
      client: {
        customers: { create: jest.fn() },
        checkout: { sessions: { create: jest.fn() } },
        subscriptions: { update: jest.fn() },
      },
      getCheckoutPriceId: jest.fn(() => 'price_single_plan'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionService,
        {
          provide: getRepositoryToken(User),
          useValue: usersRepositoryMock,
        },
        {
          provide: getRepositoryToken(Subscription),
          useValue: subscriptionsRepositoryMock,
        },
        {
          provide: StripeService,
          useValue: stripeServiceMock,
        },
      ],
    }).compile();

    service = module.get(SubscriptionService);
    usersRepository = module.get(getRepositoryToken(User));
    subscriptionsRepository = module.get(getRepositoryToken(Subscription));
    stripeService = module.get(StripeService);
  });

  it('creates a checkout session and stripe customer for first subscription', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 1,
      email: 'user@example.com',
      stripeCustomerId: null,
    } as User);
    usersRepository.save.mockImplementation(
      async (user: Partial<User>) => user as User,
    );
    stripeService.client.customers.create.mockResolvedValue({
      id: 'cus_123',
    });
    stripeService.client.checkout.sessions.create.mockResolvedValue({
      url: 'https://checkout.stripe.test/session_123',
    });

    const result = await service.createCheckoutSession(1, {
      successUrl: 'https://app.example.com/success',
      cancelUrl: 'https://app.example.com/cancel',
    });

    expect(result).toEqual({
      sessionUrl: 'https://checkout.stripe.test/session_123',
    });
    expect(stripeService.client.customers.create).toHaveBeenCalledWith({
      email: 'user@example.com',
      metadata: { userId: '1' },
    });
    expect(usersRepository['save']).toHaveBeenCalledWith(
      expect.objectContaining({ stripeCustomerId: 'cus_123' }),
    );
    expect(stripeService.client.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'subscription',
        customer: 'cus_123',
        line_items: [{ price: 'price_single_plan', quantity: 1 }],
      }),
    );
  });

  it('returns null subscription status when user has no stripe customer id', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 1,
      email: 'user@example.com',
      stripeCustomerId: null,
    } as User);

    const result = await service.getStatus(1);

    expect(result).toEqual({ subscription: null });
    expect(subscriptionsRepository['findOne']).not.toHaveBeenCalled();
  });

  it('throws when checkout is requested for an unknown user', async () => {
    usersRepository.findOne.mockResolvedValue(null);

    await expect(
      service.createCheckoutSession(999, {
        successUrl: 'https://app.example.com/success',
        cancelUrl: 'https://app.example.com/cancel',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

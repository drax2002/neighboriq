import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MailService } from './mail.service';
import { AuthService } from './auth.service';
import { User } from '../users/entities/user.entity';
import { Subscription } from '../subscriptions/entities/subscription.entity';

describe('AuthService', () => {
  let service: AuthService;
  let usersRepository: jest.Mocked<Repository<User>>;
  let subscriptionsRepository: jest.Mocked<Repository<Subscription>>;

  beforeEach(async () => {
    const usersRepositoryMock = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    };
    const subscriptionsRepositoryMock = {
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: getRepositoryToken(User),
          useValue: usersRepositoryMock,
        },
        {
          provide: getRepositoryToken(Subscription),
          useValue: subscriptionsRepositoryMock,
        },
        {
          provide: JwtService,
          useValue: { signAsync: jest.fn() },
        },
        {
          provide: MailService,
          useValue: { sendConfirmationEmail: jest.fn() },
        },
      ],
    }).compile();

    service = module.get(AuthService);
    usersRepository = module.get(getRepositoryToken(User));
    subscriptionsRepository = module.get(getRepositoryToken(Subscription));
  });

  it('returns hasPaidSubscription false when user has no stripe customer id', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 1,
      email: 'user@example.com',
      stripeCustomerId: null,
    } as User);

    await expect(service.getMe(1)).resolves.toEqual({
      user: {
        sub: 1,
        email: 'user@example.com',
        hasPaidSubscription: false,
      },
    });
    expect(subscriptionsRepository.findOne).not.toHaveBeenCalled();
  });

  it('returns hasPaidSubscription false when the latest matching subscription is not active', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 1,
      email: 'user@example.com',
      stripeCustomerId: 'cus_123',
    } as User);
    subscriptionsRepository.findOne.mockResolvedValue(null);

    await expect(service.getMe(1)).resolves.toEqual({
      user: {
        sub: 1,
        email: 'user@example.com',
        hasPaidSubscription: false,
      },
    });
    expect(subscriptionsRepository.findOne).toHaveBeenCalledWith({
      where: { stripeCustomerId: 'cus_123', status: 'active' },
      order: { updatedAt: 'DESC' },
    });
  });

  it('returns hasPaidSubscription true when the user has an active subscription', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 1,
      email: 'user@example.com',
      stripeCustomerId: 'cus_123',
    } as User);
    subscriptionsRepository.findOne.mockResolvedValue({
      id: 10,
      stripeCustomerId: 'cus_123',
      stripeSubscriptionId: 'sub_123',
      stripePriceId: 'price_123',
      status: 'active',
    } as Subscription);

    await expect(service.getMe(1)).resolves.toEqual({
      user: {
        sub: 1,
        email: 'user@example.com',
        hasPaidSubscription: true,
      },
    });
  });

  it('throws when the bearer token refers to a missing user', async () => {
    usersRepository.findOne.mockResolvedValue(null);

    await expect(service.getMe(999)).rejects.toThrow(
      new UnauthorizedException('Invalid bearer token'),
    );
  });
});

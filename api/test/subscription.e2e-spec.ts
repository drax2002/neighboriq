import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { join } from 'path';
import Stripe from 'stripe';
import { MailService } from '../src/auth/mail.service';
import { StripeService } from '../src/stripe/stripe.service';

type SignUpResponse = {
  message: string;
};

type AuthResponse = {
  accessToken: string;
};

type CheckoutResponse = {
  sessionUrl: string;
};

type WebhookResponse = {
  received: boolean;
};

type SubscriptionStatusResponse = {
  subscription: {
    stripeCustomerId: string;
    stripeSubscriptionId: string;
    stripePriceId: string;
    status: string;
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: string | null;
  } | null;
};

type MessageResponse = {
  message: string;
};

type UserRow = {
  id: number;
  email: string;
  stripeCustomerId: string | null;
  emailConfirmationToken: string | null;
};

type SubscriptionRow = {
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  stripePriceId: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
};

const withOriginHeader = (req: request.Test) =>
  req.set('x-origin-verify', process.env.ORIGIN_SECRET!);

describe('Subscriptions (e2e)', () => {
  let app: INestApplication | undefined;
  let dataSource: DataSource | undefined;
  let migrationDataSource: DataSource | undefined;
  let httpServer: App | undefined;
  let postgresContainer: StartedPostgreSqlContainer | undefined;
  let accessToken: string;
  let userId: number;
  let latestWebhookEvent: Stripe.Event;

  const sendConfirmationEmail = jest.fn<Promise<void>, [string, string]>();

  const stripeCustomersCreate = jest.fn();
  const stripeCheckoutSessionsCreate = jest.fn();
  const stripeSubscriptionsRetrieve = jest.fn();
  const stripeSubscriptionsUpdate = jest.fn();
  const stripeWebhooksConstructEvent = jest.fn();
  const getCheckoutPriceId = jest.fn();

  const mailServiceMock: Pick<MailService, 'sendConfirmationEmail'> = {
    sendConfirmationEmail,
  };

  const stripeServiceMock: Pick<
    StripeService,
    'client' | 'getCheckoutPriceId'
  > = {
    client: {
      customers: {
        create: stripeCustomersCreate,
      },
      checkout: {
        sessions: {
          create: stripeCheckoutSessionsCreate,
        },
      },
      subscriptions: {
        retrieve: stripeSubscriptionsRetrieve,
        update: stripeSubscriptionsUpdate,
      },
      webhooks: {
        constructEvent: stripeWebhooksConstructEvent,
      },
    } as unknown as Stripe,
    getCheckoutPriceId,
  };

  const uniqueEmail = `subscription-user-${Date.now()}@example.com`;
  const testDatabaseName = `neighbour_iq_test_subscription_${Date.now()}`;
  const signUpPayload = {
    name: 'Subscription Test User',
    email: uniqueEmail,
    password: 'password123',
  };
  const shouldReuseContainer = process.env.CI !== 'true';

  const activeStripeSubscription = {
    id: 'sub_test_123',
    customer: 'cus_test_123',
    status: 'active',
    cancel_at_period_end: false,
    items: {
      data: [
        {
          price: {
            id: 'price_test_subscription',
          },
          current_period_end: 1_900_000_000,
        },
      ],
    },
  } as unknown as Stripe.Subscription;

  const cancelingStripeSubscription = {
    ...activeStripeSubscription,
    cancel_at_period_end: true,
  } as Stripe.Subscription;

  jest.setTimeout(120000);

  beforeAll(async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_mock';
    process.env.STRIPE_SUBSCRIPTION_PRICE_ID = 'price_test_subscription';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_mock';

    console.log('[e2e] Starting PostgreSQL test container...');
    const containerBuilder = new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase(testDatabaseName)
      .withUsername('postgres')
      .withPassword('postgres');
    if (shouldReuseContainer) {
      containerBuilder.withReuse();
    }
    postgresContainer = await containerBuilder.start();
    console.log('[e2e] PostgreSQL test container started');

    process.env.DB_HOST = postgresContainer.getHost();
    process.env.DB_PORT = postgresContainer.getPort().toString();
    process.env.DB_USERNAME = postgresContainer.getUsername();
    process.env.DB_PASSWORD = postgresContainer.getPassword();
    process.env.DB_NAME = postgresContainer.getDatabase();

    const { AppModule } = await import('../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailService)
      .useValue(mailServiceMock)
      .overrideProvider(StripeService)
      .useValue(stripeServiceMock)
      .compile();

    app = moduleFixture.createNestApplication({
      rawBody: true,
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    httpServer = app.getHttpServer() as App;

    dataSource = app.get<DataSource>(DataSource);
    migrationDataSource = new DataSource({
      type: 'postgres',
      url: postgresContainer.getConnectionUri(),
      migrations: [join(process.cwd(), 'src/database/migrations/*.ts')],
      synchronize: false,
    });
    await migrationDataSource.initialize();
    await migrationDataSource.runMigrations();

    sendConfirmationEmail.mockReset();
    sendConfirmationEmail.mockResolvedValue(undefined);
    stripeCustomersCreate.mockReset();
    stripeCheckoutSessionsCreate.mockReset();
    stripeSubscriptionsRetrieve.mockReset();
    stripeSubscriptionsUpdate.mockReset();
    stripeWebhooksConstructEvent.mockReset();
    getCheckoutPriceId.mockReset();

    getCheckoutPriceId.mockReturnValue('price_test_subscription');
    stripeCustomersCreate.mockResolvedValue({ id: 'cus_test_123' });
    stripeCheckoutSessionsCreate.mockResolvedValue({
      url: 'https://checkout.stripe.test/session_123',
    });
    stripeSubscriptionsRetrieve.mockResolvedValue(activeStripeSubscription);
    stripeSubscriptionsUpdate.mockResolvedValue(cancelingStripeSubscription);
    stripeWebhooksConstructEvent.mockImplementation(() => latestWebhookEvent);

    const signUpResponse = await withOriginHeader(
      request(httpServer).post('/auth/sign-up'),
    )
      .send(signUpPayload)
      .expect(201);

    expect((signUpResponse.body as SignUpResponse).message).toBe(
      'User created. Please confirm your email.',
    );

    const users = await dataSource.query<UserRow[]>(
      'SELECT id, email, "stripeCustomerId", "emailConfirmationToken" FROM users WHERE email = $1',
      [signUpPayload.email],
    );
    const user = users[0];
    if (!user?.emailConfirmationToken) {
      throw new Error('Expected email confirmation token to exist');
    }

    userId = user.id;

    await withOriginHeader(request(httpServer).get('/auth/confirm-email'))
      .query({ token: user.emailConfirmationToken })
      .expect(200);

    const signInResponse = await withOriginHeader(
      request(httpServer).post('/auth/sign-in'),
    )
      .send({
        email: signUpPayload.email,
        password: signUpPayload.password,
      })
      .expect(201);

    accessToken = (signInResponse.body as AuthResponse).accessToken;
    if (!accessToken) {
      throw new Error('Expected access token after sign in');
    }
  });

  afterAll(async () => {
    await app?.close();
    await migrationDataSource?.destroy();
    if (!shouldReuseContainer) {
      await postgresContainer?.stop();
    }
  });

  beforeEach(() => {
    stripeCustomersCreate.mockClear();
    stripeCheckoutSessionsCreate.mockClear();
    stripeSubscriptionsRetrieve.mockClear();
    stripeSubscriptionsUpdate.mockClear();
    stripeWebhooksConstructEvent.mockClear();
    getCheckoutPriceId.mockClear();

    getCheckoutPriceId.mockReturnValue('price_test_subscription');
    stripeCustomersCreate.mockResolvedValue({ id: 'cus_test_123' });
    stripeCheckoutSessionsCreate.mockResolvedValue({
      url: 'https://checkout.stripe.test/session_123',
    });
    stripeSubscriptionsRetrieve.mockResolvedValue(activeStripeSubscription);
    stripeSubscriptionsUpdate.mockResolvedValue(cancelingStripeSubscription);
    stripeWebhooksConstructEvent.mockImplementation(() => latestWebhookEvent);
  });

  it('creates a checkout session and stores stripe customer id on the user', async () => {
    const response = await withOriginHeader(
      request(httpServer!).post('/subscriptions/checkout'),
    )
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        successUrl: 'https://app.example.com/success',
        cancelUrl: 'https://app.example.com/cancel',
      })
      .expect(201);

    const body = response.body as CheckoutResponse;
    expect(body.sessionUrl).toBe('https://checkout.stripe.test/session_123');

    expect(stripeCustomersCreate).toHaveBeenCalledWith({
      email: signUpPayload.email,
      metadata: { userId: String(userId) },
    });
    expect(stripeCheckoutSessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'subscription',
        customer: 'cus_test_123',
        success_url: 'https://app.example.com/success',
        cancel_url: 'https://app.example.com/cancel',
        line_items: [{ price: 'price_test_subscription', quantity: 1 }],
      }),
    );

    const users = await dataSource!.query<UserRow[]>(
      'SELECT id, email, "stripeCustomerId" FROM users WHERE id = $1',
      [userId],
    );
    expect(users[0]?.stripeCustomerId).toBe('cus_test_123');
  });

  it('processes checkout completion webhook and persists subscription state', async () => {
    latestWebhookEvent = {
      id: 'evt_checkout_completed',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          customer: 'cus_test_123',
          subscription: 'sub_test_123',
          metadata: { userId: String(userId) },
        },
      },
    } as unknown as Stripe.Event;

    const response = await withOriginHeader(
      request(httpServer!).post('/webhooks/stripe'),
    )
      .set('stripe-signature', 'sig_test_123')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({}));
    // .expect(201);

    // console.log('asdasdas', response);

    const body = response.body as WebhookResponse;
    expect(body.received).toBe(true);
    expect(stripeWebhooksConstructEvent).toHaveBeenCalledWith(
      expect.any(Buffer),
      'sig_test_123',
      'whsec_test_mock',
    );
    expect(stripeSubscriptionsRetrieve).toHaveBeenCalledWith('sub_test_123');

    const subscriptions = await dataSource!.query<SubscriptionRow[]>(
      'SELECT "stripeCustomerId", "stripeSubscriptionId", "stripePriceId", status, "cancelAtPeriodEnd", "currentPeriodEnd" FROM subscriptions WHERE "stripeSubscriptionId" = $1',
      ['sub_test_123'],
    );
    const subscription = subscriptions[0];
    if (!subscription) {
      throw new Error('Expected subscription to be persisted');
    }

    expect(subscription.stripeCustomerId).toBe('cus_test_123');
    expect(subscription.stripeSubscriptionId).toBe('sub_test_123');
    expect(subscription.stripePriceId).toBe('price_test_subscription');
    expect(subscription.status).toBe('active');
    expect(subscription.cancelAtPeriodEnd).toBe(false);
    expect(subscription.currentPeriodEnd).toBeTruthy();
  });

  it('returns the current subscription status for the authenticated user', async () => {
    const response = await withOriginHeader(
      request(httpServer!).get('/subscriptions/status'),
    )
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const body = response.body as SubscriptionStatusResponse;
    expect(body.subscription).toBeDefined();
    expect(body.subscription?.stripeSubscriptionId).toBe('sub_test_123');
    expect(body.subscription?.status).toBe('active');
    expect(body.subscription?.cancelAtPeriodEnd).toBe(false);
  });

  it('cancels the active subscription at period end and updates persisted state', async () => {
    const response = await withOriginHeader(
      request(httpServer!).post('/subscriptions/cancel'),
    )
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(201);

    const body = response.body as MessageResponse;
    expect(body.message).toBe('Subscription will cancel at period end');
    expect(stripeSubscriptionsUpdate).toHaveBeenCalledWith('sub_test_123', {
      cancel_at_period_end: true,
    });

    const subscriptions = await dataSource!.query<SubscriptionRow[]>(
      'SELECT "stripeSubscriptionId", status, "cancelAtPeriodEnd" FROM subscriptions WHERE "stripeSubscriptionId" = $1',
      ['sub_test_123'],
    );

    expect(subscriptions[0]?.stripeSubscriptionId).toBe('sub_test_123');
    expect(subscriptions[0]?.status).toBe('active');
    expect(subscriptions[0]?.cancelAtPeriodEnd).toBe(true);
  });
});

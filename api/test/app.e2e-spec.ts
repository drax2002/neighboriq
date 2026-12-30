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
import { MailService } from '../src/auth/mail.service';

type SignUpResponse = {
  message: string;
};

type AuthResponse = {
  accessToken: string;
};

type MessageResponse = {
  message: string;
};

type ErrorResponse = {
  message: string;
  statusCode: number;
};

type DbUserRow = {
  name: string;
  email: string;
  password: string;
  isEmailConfirmed: boolean;
  emailConfirmationToken: string | null;
  emailConfirmationExpires: Date | null;
};

type MeResponse = {
  user: {
    sub: number;
    email: string;
    hasPaidSubscription: boolean;
  };
};

const withOriginHeader = (req: request.Test) =>
  req.set('x-origin-verify', process.env.ORIGIN_SECRET!);

describe('Auth (e2e)', () => {
  let app: INestApplication | undefined;
  let dataSource: DataSource | undefined;
  let migrationDataSource: DataSource | undefined;
  let httpServer: App | undefined;
  let postgresContainer: StartedPostgreSqlContainer | undefined;
  let createdAccessToken: string;
  let emailConfirmationToken: string;

  const sendConfirmationEmail = jest.fn<Promise<void>, [string, string]>();
  const mailServiceMock: Pick<MailService, 'sendConfirmationEmail'> = {
    sendConfirmationEmail,
  };

  const uniqueEmail = `user-${Date.now()}@example.com`;
  const testDatabaseName = `neighbour_iq_test_auth_${Date.now()}`;
  const signUpPayload = {
    name: 'Test User',
    email: uniqueEmail,
    password: 'password123',
  };
  const shouldReuseContainer = process.env.CI !== 'true';

  jest.setTimeout(120000);

  beforeAll(async () => {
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
      .compile();

    app = moduleFixture.createNestApplication();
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
  });

  afterAll(async () => {
    await app?.close();
    await migrationDataSource?.destroy();
    if (!shouldReuseContainer) {
      await postgresContainer?.stop();
    }
  });

  beforeEach(() => {
    sendConfirmationEmail.mockReset();
    sendConfirmationEmail.mockResolvedValue(undefined);
  });

  it('creates user, stores confirmation details, and sends email confirmation', async () => {
    const response = await withOriginHeader(
      request(httpServer!).post('/auth/sign-up'),
    )
      .send(signUpPayload)
      .expect(201);

    const body = response.body as SignUpResponse;
    expect(body.message).toBe('User created. Please confirm your email.');

    const users = await dataSource!.query<DbUserRow[]>(
      'SELECT name, email, password, "isEmailConfirmed", "emailConfirmationToken", "emailConfirmationExpires" FROM users WHERE email = $1',
      [signUpPayload.email],
    );
    expect(users).toHaveLength(1);

    const user = users[0];
    if (!user) {
      throw new Error('Expected user to be persisted');
    }

    expect(user.name).toBe(signUpPayload.name);
    expect(user.email).toBe(signUpPayload.email);
    expect(user.password).not.toBe(signUpPayload.password);
    expect(user.isEmailConfirmed).toBe(false);
    expect(user.emailConfirmationToken).toEqual(expect.any(String));
    expect(user.emailConfirmationExpires).toBeTruthy();
    expect(user.emailConfirmationExpires!.getTime()).toBeGreaterThan(
      Date.now(),
    );

    emailConfirmationToken = user.emailConfirmationToken!;

    expect(sendConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(sendConfirmationEmail).toHaveBeenCalledWith(
      signUpPayload.email,
      emailConfirmationToken,
    );
  });

  it('rejects duplicate sign-up requests', async () => {
    const response = await withOriginHeader(
      request(httpServer!).post('/auth/sign-up'),
    )
      .send(signUpPayload)
      .expect(400);

    const body = response.body as ErrorResponse;
    expect(body.statusCode).toBe(400);
    expect(body.message).toBe('Email already registered');
    expect(sendConfirmationEmail).not.toHaveBeenCalled();
  });

  it('rejects sign-in before email confirmation', async () => {
    const response = await withOriginHeader(
      request(httpServer!).post('/auth/sign-in'),
    )
      .send({
        email: signUpPayload.email,
        password: signUpPayload.password,
      })
      .expect(401);

    const body = response.body as ErrorResponse;
    expect(body.statusCode).toBe(401);
    expect(body.message).toBe('Confirm your email address');
  });

  it('rejects email confirmation with an invalid token', async () => {
    const response = await withOriginHeader(
      request(httpServer!).get('/auth/confirm-email'),
    )
      .query({ token: 'invalid-token' })
      .expect(400);

    const body = response.body as ErrorResponse;
    expect(body.statusCode).toBe(400);
    expect(body.message).toBe('Invalid token');
  });

  it('rejects email confirmation with an expired token', async () => {
    await dataSource!.query(
      'UPDATE users SET "emailConfirmationExpires" = $1 WHERE email = $2',
      [new Date(Date.now() - 60_000), signUpPayload.email],
    );

    const response = await withOriginHeader(
      request(httpServer!).get('/auth/confirm-email'),
    )
      .query({ token: emailConfirmationToken })
      .expect(400);

    const body = response.body as ErrorResponse;
    expect(body.statusCode).toBe(400);
    expect(body.message).toBe('Token expired');

    await dataSource!.query(
      'UPDATE users SET "emailConfirmationExpires" = $1 WHERE email = $2',
      [new Date(Date.now() + 60 * 60 * 1000), signUpPayload.email],
    );
  });

  it('confirms email successfully and clears confirmation fields', async () => {
    const response = await withOriginHeader(
      request(httpServer!).get('/auth/confirm-email'),
    )
      .query({ token: emailConfirmationToken })
      .expect(200);

    const body = response.body as MessageResponse;
    expect(body.message).toBe('Email confirmed successfully');

    const users = await dataSource!.query<DbUserRow[]>(
      'SELECT "isEmailConfirmed", "emailConfirmationToken", "emailConfirmationExpires" FROM users WHERE email = $1',
      [signUpPayload.email],
    );
    const user = users[0];
    if (!user) {
      throw new Error('Expected confirmed user to exist');
    }

    expect(user.isEmailConfirmed).toBe(true);
    expect(user.emailConfirmationToken).toBeNull();
    expect(user.emailConfirmationExpires).toBeNull();
  });

  it('signs in confirmed user successfully', async () => {
    const response = await withOriginHeader(
      request(httpServer!).post('/auth/sign-in'),
    )
      .send({
        email: signUpPayload.email,
        password: signUpPayload.password,
      })
      .expect(201);

    const body = response.body as AuthResponse;
    expect(body.accessToken).toBeDefined();
    createdAccessToken = body.accessToken;
  });

  it('rejects sign-in with invalid credentials', async () => {
    const response = await withOriginHeader(
      request(httpServer!).post('/auth/sign-in'),
    )
      .send({
        email: signUpPayload.email,
        password: 'wrong-password',
      })
      .expect(401);

    const body = response.body as ErrorResponse;
    expect(body.statusCode).toBe(401);
    expect(body.message).toBe('Invalid credentials');
  });

  it('returns 401 for protected route with missing token', () => {
    return withOriginHeader(request(httpServer!).get('/auth/me'))
      .expect(401)
      .expect(({ body }: { body: ErrorResponse }) => {
        expect(body.message).toBe('Missing bearer token');
      });
  });

  it('returns 401 for protected route with invalid token', () => {
    return withOriginHeader(request(httpServer!).get('/auth/me'))
      .set('Authorization', 'Bearer invalid-token')
      .expect(401)
      .expect(({ body }: { body: ErrorResponse }) => {
        expect(body.message).toBe('Invalid bearer token');
      });
  });

  it('allows protected route with valid bearer token', () => {
    return withOriginHeader(request(httpServer!).get('/auth/me'))
      .set('Authorization', `Bearer ${createdAccessToken}`)
      .expect(200)
      .expect(({ body }: { body: MeResponse }) => {
        expect(body.user).toBeDefined();
        expect(body.user.email).toBe(signUpPayload.email);
        expect(body.user.hasPaidSubscription).toBe(false);
      });
  });

  it('returns hasPaidSubscription true when user has an active subscription', async () => {
    await dataSource!.query(
      'UPDATE users SET "stripeCustomerId" = $1 WHERE email = $2',
      ['cus_auth_test_123', signUpPayload.email],
    );

    const users = await dataSource!.query<Array<{ id: number }>>(
      'SELECT id FROM users WHERE email = $1',
      [signUpPayload.email],
    );
    const user = users[0];
    if (!user) {
      throw new Error('Expected user to exist');
    }

    await dataSource!.query(
      `INSERT INTO subscriptions
      ("stripeCustomerId", "stripeSubscriptionId", "stripePriceId", status, "currentPeriodEnd", "cancelAtPeriodEnd", created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())`,
      [
        'cus_auth_test_123',
        `sub_auth_test_${user.id}`,
        'price_auth_test_123',
        'active',
        new Date(Date.now() + 60 * 60 * 1000),
        false,
      ],
    );

    await withOriginHeader(request(httpServer!).get('/auth/me'))
      .set('Authorization', `Bearer ${createdAccessToken}`)
      .expect(200)
      .expect(({ body }: { body: MeResponse }) => {
        expect(body.user.email).toBe(signUpPayload.email);
        expect(body.user.hasPaidSubscription).toBe(true);
      });
  });

  it('blocks requests without the origin verification header', () => {
    return request(httpServer!)
      .get('/auth/me')
      .expect(403)
      .expect(({ body }: { body: ErrorResponse }) => {
        expect(body.message).toBe(
          'Direct access blocked. Only AWS CloudFront Distribution can access',
        );
      });
  });
});

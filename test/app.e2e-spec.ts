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

type AuthResponse = {
  accessToken: string;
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
  };
};

describe('Auth (e2e)', () => {
  let app: INestApplication | undefined;
  let dataSource: DataSource | undefined;
  let migrationDataSource: DataSource | undefined;
  let httpServer: App | undefined;
  let postgresContainer: StartedPostgreSqlContainer | undefined;
  let createdAccessToken: string;

  const uniqueEmail = `user-${Date.now()}@example.com`;
  const signUpPayload = {
    name: 'Test User',
    email: uniqueEmail,
    password: 'password123',
  };
  const shouldReuseContainer = process.env.CI !== 'true';

  jest.setTimeout(120000);

  beforeAll(async () => {
    // First pull/start can be slow; explicit logs make startup stage visible.
    console.log('[e2e] Starting PostgreSQL test container...');
    const containerBuilder = new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('neighbour_iq_test')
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
    }).compile();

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

  it('creates user successfully and persists in DB', async () => {
    const response = await request(httpServer!)
      .post('/auth/sign-up')
      .send(signUpPayload)
      .expect(201);

    const body = response.body as AuthResponse;
    expect(body.accessToken).toBeDefined();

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
    expect(user).toHaveProperty('emailConfirmationToken');
    expect(user).toHaveProperty('emailConfirmationExpires');
  });

  it('signs in confirmed user successfully', async () => {
    await dataSource!.query(
      'UPDATE users SET "isEmailConfirmed" = true, "emailConfirmationToken" = NULL, "emailConfirmationExpires" = NULL WHERE email = $1',
      [signUpPayload.email],
    );

    const response = await request(httpServer!)
      .post('/auth/sign-in')
      .send({
        email: signUpPayload.email,
        password: signUpPayload.password,
      })
      .expect(201);

    const body = response.body as AuthResponse;
    expect(body.accessToken).toBeDefined();
    createdAccessToken = body.accessToken;
  });

  it('returns 401 for protected route with missing token', () => {
    return request(httpServer!).get('/auth/me').expect(401);
  });

  it('returns 401 for protected route with invalid token', () => {
    return request(httpServer!)
      .get('/auth/me')
      .set('Authorization', 'Bearer invalid-token')
      .expect(401);
  });

  it('allows protected route with valid bearer token', () => {
    return request(httpServer!)
      .get('/auth/me')
      .set('Authorization', `Bearer ${createdAccessToken}`)
      .expect(200)
      .expect(({ body }: { body: MeResponse }) => {
        expect(body.user).toBeDefined();
        expect(body.user.email).toBe(signUpPayload.email);
      });
  });
});

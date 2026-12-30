import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { OriginVerifyMiddleware } from './common/middleware/origin-verify.middleware';
import { ScoreModule } from './score/score.module';
import { StripeModule } from './stripe/stripe.module';
import { SubscriptionModule } from './subscriptions/subscription.module';
import { WebhookModule } from './webhooks/webhook.module';

const getRequiredEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const getRequiredNumberEnv = (name: string): number => {
  const value = Number(getRequiredEnv(name));
  if (Number.isNaN(value)) {
    throw new Error(`Environment variable ${name} must be a number`);
  }
  return value;
};

const getSslConfig = () =>
  process.env.DB_SSL === 'true'
    ? {
        rejectUnauthorized: false,
      }
    : false;

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: getRequiredEnv('DB_HOST'),
      port: getRequiredNumberEnv('DB_PORT'),
      username: getRequiredEnv('DB_USERNAME'),
      password: getRequiredEnv('DB_PASSWORD'),
      database: getRequiredEnv('DB_NAME'),
      autoLoadEntities: true,
      synchronize: false,
      ssl: getSslConfig(),
    }),
    AuthModule,
    ScoreModule,
    StripeModule,
    SubscriptionModule,
    WebhookModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(OriginVerifyMiddleware).forRoutes('*');
  }
}

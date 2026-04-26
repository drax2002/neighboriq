import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StringValue } from 'ms';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { BearerAuthGuard } from './guards/bearer-auth.guard';
import { User } from '../users/entities/user.entity';
import { MailService } from './mail.service';
import { Subscription } from '../subscriptions/entities/subscription.entity';

const getRequiredEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const getJwtExpiresIn = (): number | StringValue => {
  const value = getRequiredEnv('JWT_EXPIRES_IN');
  if (/^\d+$/.test(value)) {
    return Number(value);
  }
  return value as StringValue;
};

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Subscription]),
    JwtModule.register({
      secret: getRequiredEnv('JWT_SECRET'),
      signOptions: {
        expiresIn: getJwtExpiresIn(),
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, BearerAuthGuard, MailService],
  exports: [BearerAuthGuard, JwtModule],
})
export class AuthModule {}

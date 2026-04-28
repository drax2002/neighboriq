import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../users/entities/user.entity';
import { Subscription } from '../subscriptions/entities/subscription.entity';
import { SignUpDto } from './dto/sign-up.dto';
import { SignInDto } from './dto/sign-in.dto';
import { SaveOnboardingDto } from './dto/save-onboarding.dto';
import { MailService } from './mail.service';
import { randomBytes } from 'crypto';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Subscription)
    private readonly subscriptionsRepository: Repository<Subscription>,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
  ) {}

  async signUp(dto: SignUpDto) {
    const existingUser = await this.usersRepository.findOne({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new BadRequestException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const emailToken = randomBytes(32).toString('hex');

    const emailTokenExpires = new Date(Date.now() + 1000 * 60 * 60);

    const user = this.usersRepository.create({
      name: dto.name,
      email: dto.email,
      password: passwordHash,

      emailConfirmationToken: emailToken,
      emailConfirmationExpires: emailTokenExpires,

      isEmailConfirmed: false,
    });

    const savedUser = await this.usersRepository.save(user);

    await this.mailService.sendConfirmationEmail(savedUser.email, emailToken);

    return {
      message: 'User created. Please confirm your email.',
    };
  }

  async signIn(dto: SignInDto): Promise<{ accessToken: string }> {
    const user = await this.usersRepository.findOne({
      where: { email: dto.email },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isEmailConfirmed) {
      throw new UnauthorizedException('Confirm your email address');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const accessToken = await this.signToken(user.id, user.email);
    return { accessToken };
  }

  async getMe(userId: number) {
    const user = await this.usersRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid bearer token');
    }

    let hasPaidSubscription = false;

    if (user.stripeCustomerId) {
      const subscription = await this.subscriptionsRepository.findOne({
        where: { stripeCustomerId: user.stripeCustomerId, status: 'active' },
        order: { updatedAt: 'DESC' },
      });

      hasPaidSubscription = Boolean(subscription);
    }

    return {
      user: {
        sub: user.id,
        email: user.email,
        hasPaidSubscription,
        name: user.name,
        isEmailConfirmed: user.isEmailConfirmed,
        isOnboarded: user.isOnboarded,
        isStudent: user.isStudent,
        university: user.university,
        housingIntent: user.housingIntent,
        preferences: user.preferences,
      },
    };
  }

  async saveOnboarding(userId: number, dto: SaveOnboardingDto) {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    if (dto.name) user.name = dto.name;
    user.housingIntent = dto.housingIntent;
    user.isStudent = dto.isStudent;
    user.university = dto.isStudent ? (dto.university ?? null) : null;
    user.preferences = dto.preferences;
    user.isOnboarded = true;

    await this.usersRepository.save(user);
    return { ok: true };
  }

  private async signToken(userId: number, email: string): Promise<string> {
    return this.jwtService.signAsync({
      sub: userId,
      email,
    });
  }

  async confirmEmail(token: string) {
    const user = await this.usersRepository.findOne({
      where: { emailConfirmationToken: token },
    });

    if (!user) {
      throw new BadRequestException('Invalid token');
    }

    if (!user.emailConfirmationExpires) {
      throw new BadRequestException('Token expired');
    }

    const now = new Date();
    const expires = new Date(user.emailConfirmationExpires.toISOString());

    if (expires.getTime() < now.getTime()) {
      throw new BadRequestException('Token expired');
    }

    user.isEmailConfirmed = true;
    user.emailConfirmationToken = null;
    user.emailConfirmationExpires = null;

    await this.usersRepository.save(user);

    return { message: 'Email confirmed successfully' };
  }
}

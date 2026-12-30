import { Body, Controller, Get, Patch, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { SignUpDto } from './dto/sign-up.dto';
import { SignInDto } from './dto/sign-in.dto';
import { SaveOnboardingDto } from './dto/save-onboarding.dto';
import { Protected } from './decorators/protected.decorator';

type AuthenticatedRequest = Request & {
  user?: {
    sub: number;
    email: string;
  };
};

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('sign-up')
  signUp(@Body() dto: SignUpDto) {
    return this.authService.signUp(dto);
  }

  @Post('sign-in')
  signIn(@Body() dto: SignInDto): Promise<{ accessToken: string }> {
    return this.authService.signIn(dto);
  }

  @Get('confirm-email')
  confirmEmail(@Query('token') token: string) {
    return this.authService.confirmEmail(token);
  }

  @Protected()
  @Get('me')
  getMe(@Req() req: AuthenticatedRequest): Promise<{
    user: {
      sub: number;
      name: string;
      email: string;
      hasPaidSubscription: boolean;
      isEmailConfirmed: boolean;
      isOnboarded: boolean;
    };
  }> {
    return this.authService.getMe(req.user!.sub);
  }

  @Protected()
  @Patch('me/onboarding')
  saveOnboarding(
    @Req() req: AuthenticatedRequest,
    @Body() dto: SaveOnboardingDto,
  ) {
    return this.authService.saveOnboarding(req.user!.sub, dto);
  }
}

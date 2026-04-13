import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { SignUpDto } from './dto/sign-up.dto';
import { SignInDto } from './dto/sign-in.dto';
import { Protected } from './decorators/protected.decorator';

type AuthenticatedRequest = Request & {
  user?: {
    sub: number;
    email: string;
  };
};

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) { }

  @Post('sign-up')
  signUp(@Body() dto: SignUpDto): Promise<{ accessToken: string }> {
    return this.authService.signUp(dto);
  }

  @Post('sign-in')
  signIn(@Body() dto: SignInDto): Promise<{ accessToken: string }> {
    return this.authService.signIn(dto);
  }

  @Protected()
  @Get('me')
  getMe(@Req() req: AuthenticatedRequest): {
    user: AuthenticatedRequest['user'];
  } {
    return { user: req.user };
  }
}

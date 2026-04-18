import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { Protected } from '../auth/decorators/protected.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { CreateCheckoutSessionDto } from './dto/create-checkout-session.dto';
import { SubscriptionService } from './subscription.service';

type AuthenticatedRequest = Request & {
  user?: AuthUser;
};

@Controller('subscriptions')
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Protected()
  @Post('checkout')
  createCheckoutSession(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateCheckoutSessionDto,
  ) {
    return this.subscriptionService.createCheckoutSession(req.user!.sub, dto);
  }

  @Protected()
  @Get('status')
  getStatus(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.getStatus(req.user!.sub);
  }

  @Protected()
  @Post('cancel')
  cancel(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.cancel(req.user!.sub);
  }
}

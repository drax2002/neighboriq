import { UseGuards } from '@nestjs/common';
import { BearerAuthGuard } from '../guards/bearer-auth.guard';

export const Protected = () => UseGuards(BearerAuthGuard);

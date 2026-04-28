import { ForbiddenException, Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

@Injectable()
export class OriginVerifyMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    // if (req.headers['x-origin-verify'] !== process.env.ORIGIN_SECRET) {
    //   throw new ForbiddenException(
    //     'Direct access blocked. Only AWS CloudFront Distribution can access',
    //   );
    // }

    next();
  }
}

import { type ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ErrorCode } from '@bidstream/shared';

/**
 * Same limits as the stock guard, answered in the API's own error shape.
 *
 * HTTP only: registered globally, the stock guard also runs for socket
 * messages, reaches for an HTTP response that a socket does not have, and
 * fails every subscription. Sockets here are read-only and capped per
 * connection, so they need no request budget.
 */
@Injectable()
export class ApiThrottlerGuard extends ThrottlerGuard {
  protected override async shouldSkip(context: ExecutionContext): Promise<boolean> {
    return context.getType() !== 'http' || (await super.shouldSkip(context));
  }

  protected override async throwThrottlingException(): Promise<void> {
    throw new HttpException(
      { code: ErrorCode.RateLimited, message: 'Too many requests, slow down a little' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

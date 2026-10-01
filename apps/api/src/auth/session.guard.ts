import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ErrorCode } from '@bidstream/shared';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import { SESSION_COOKIE, type AuthUser } from './session.js';

export type AuthenticatedRequest = Request & { user: AuthUser };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token: unknown = request.cookies?.[SESSION_COOKIE];
    const user = typeof token === 'string' ? await this.auth.verifyToken(token) : null;
    if (!user) {
      throw new UnauthorizedException({
        code: ErrorCode.Unauthorized,
        message: 'Sign in to continue',
      });
    }
    request.user = user;
    return true;
  }
}

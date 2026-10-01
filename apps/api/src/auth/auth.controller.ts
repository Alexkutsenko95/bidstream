import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ErrorCode,
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
  type UserDto,
} from '@bidstream/shared';
import type { Response } from 'express';
import { ENV, type Env } from '../config/env.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import type { UserRow } from '../db/schema.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';
import { SESSION_COOKIE, sessionCookieOptions, type AuthUser } from './session.js';
import { SessionGuard } from './session.guard.js';

const toUserDto = (user: UserRow): UserDto => ({
  id: user.id,
  email: user.email,
  displayName: user.displayName,
});

// Password guessing is the obvious abuse here, so these routes get a tight budget.
const authThrottle = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('register')
  @Throttle(authThrottle)
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<UserDto> {
    const user = await this.auth.register(body);
    await this.startSession(res, user);
    return toUserDto(user);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle(authThrottle)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<UserDto> {
    const user = await this.auth.login(body);
    await this.startSession(res, user);
    return toUserDto(user);
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(this.env));
  }

  @Get('me')
  @UseGuards(SessionGuard)
  async me(@CurrentUser() current: AuthUser): Promise<UserDto> {
    // The token can outlive the account; the database has the final word.
    const user = await this.auth.findById(current.id);
    if (!user) {
      throw new UnauthorizedException({ code: ErrorCode.Unauthorized, message: 'Sign in again' });
    }
    return toUserDto(user);
  }

  private async startSession(res: Response, user: UserRow): Promise<void> {
    const token = await this.auth.issueToken(user);
    res.cookie(SESSION_COOKIE, token, {
      ...sessionCookieOptions(this.env),
      maxAge: this.env.SESSION_TTL_HOURS * 60 * 60 * 1000,
    });
  }
}

import type { CookieOptions } from 'express';
import type { Env } from '../config/env.js';

export const SESSION_COOKIE = 'bidstream_session';

/** What a verified session tells us about the caller. */
export interface AuthUser {
  id: string;
  displayName: string;
}

export interface SessionClaims {
  sub: string;
  name: string;
}

export function sessionCookieOptions(env: Env): CookieOptions {
  return {
    // Unreachable from JavaScript: an XSS bug cannot walk away with the session.
    httpOnly: true,
    // Lax plus JSON-only endpoints keeps cross-site form posts from riding the cookie.
    sameSite: 'lax',
    secure: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
    path: '/',
  };
}

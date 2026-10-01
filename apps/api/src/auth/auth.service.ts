import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ErrorCode, type LoginInput, type RegisterInput } from '@bidstream/shared';
import { eq } from 'drizzle-orm';
import { DB, type Database } from '../db/db.module.js';
import { isUniqueViolation } from '../db/pg-errors.js';
import { users, type UserRow } from '../db/schema.js';
import { hashPassword, verifyPassword } from './password.js';
import type { AuthUser, SessionClaims } from './session.js';

// Verifying against a real hash when the email is unknown keeps the response
// time the same either way, so the endpoint does not leak which emails exist.
const decoyHash = hashPassword('decoy password that matches nothing');

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly jwt: JwtService,
  ) {}

  async register(input: RegisterInput): Promise<UserRow> {
    const passwordHash = await hashPassword(input.password);
    try {
      const [user] = await this.db
        .insert(users)
        .values({ email: input.email, displayName: input.displayName, passwordHash })
        .returning();
      return user!;
    } catch (error) {
      if (isUniqueViolation(error, 'users_email_key')) {
        throw new ConflictException({
          code: ErrorCode.EmailTaken,
          message: 'An account with this email already exists',
        });
      }
      throw error;
    }
  }

  async login(input: LoginInput): Promise<UserRow> {
    const [user] = await this.db.select().from(users).where(eq(users.email, input.email)).limit(1);
    const valid = await verifyPassword(input.password, user?.passwordHash ?? (await decoyHash));
    if (!user || !valid) {
      throw new UnauthorizedException({
        code: ErrorCode.InvalidCredentials,
        message: 'Email or password is incorrect',
      });
    }
    return user;
  }

  async findById(id: string): Promise<UserRow | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return user;
  }

  issueToken(user: Pick<UserRow, 'id' | 'displayName'>): Promise<string> {
    const claims: SessionClaims = { sub: user.id, name: user.displayName };
    return this.jwt.signAsync(claims);
  }

  async verifyToken(token: string): Promise<AuthUser | null> {
    try {
      const claims = await this.jwt.verifyAsync<SessionClaims>(token);
      return { id: claims.sub, displayName: claims.name };
    } catch {
      return null;
    }
  }
}

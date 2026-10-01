import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuctionsModule } from './auctions/auctions.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ApiThrottlerGuard } from './common/throttler.guard.js';
import { ConfigModule } from './config/config.module.js';
import { ENV, type Env } from './config/env.js';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';
import { RealtimeModule } from './realtime/realtime.module.js';

@Module({})
export class AppModule {
  /** Takes the parsed environment explicitly, so tests can boot several differently configured apps. */
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(env),
        DbModule,
        ThrottlerModule.forRootAsync({
          inject: [ENV],
          useFactory: (config: Env) => ({
            throttlers: [{ ttl: 60_000, limit: 300 }],
            skipIf: () => !config.THROTTLE_ENABLED,
          }),
        }),
        AuthModule,
        AuctionsModule,
        RealtimeModule,
      ],
      controllers: [HealthController],
      providers: [{ provide: APP_GUARD, useClass: ApiThrottlerGuard }],
    };
  }
}

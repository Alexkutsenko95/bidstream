import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  NotFoundException,
  Param,
  type PipeTransform,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  createAuctionSchema,
  ErrorCode,
  listAuctionsQuerySchema,
  placeBidSchema,
  type AuctionDetailDto,
  type AuctionDto,
  type CreateAuctionInput,
  type PlaceBidInput,
  type PlaceBidResultDto,
} from '@bidstream/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/session.js';
import { SessionGuard } from '../auth/session.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AuctionQueries } from './auction.queries.js';
import { AuctionsService } from './auctions.service.js';

const RECENT_BIDS = 20;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,100}$/;
const uuid = z.uuid();

/** A malformed id cannot name an auction, so it is a 404 rather than a validation error. */
class AuctionIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!uuid.safeParse(value).success) {
      throw new NotFoundException({ code: ErrorCode.NotFound, message: 'Auction not found' });
    }
    return value;
  }
}

@Controller('auctions')
export class AuctionsController {
  constructor(
    private readonly auctions: AuctionsService,
    private readonly queries: AuctionQueries,
  ) {}

  @Get()
  async list(
    @Query(new ZodValidationPipe(listAuctionsQuerySchema))
    query: z.infer<typeof listAuctionsQuerySchema>,
  ): Promise<{ items: AuctionDto[]; serverNow: string }> {
    const items = await this.queries.listAuctions(query.status);
    return { items, serverNow: new Date().toISOString() };
  }

  @Get(':id')
  async get(@Param('id', AuctionIdPipe) id: string): Promise<AuctionDetailDto> {
    const [auction, bids] = await Promise.all([
      this.queries.getAuction(id),
      this.queries.getRecentBids(id, RECENT_BIDS),
    ]);
    if (!auction) {
      throw new NotFoundException({ code: ErrorCode.NotFound, message: 'Auction not found' });
    }
    return { auction, bids, serverNow: new Date().toISOString() };
  }

  @Post()
  @UseGuards(SessionGuard)
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createAuctionSchema)) body: CreateAuctionInput,
  ): Promise<AuctionDto> {
    return this.auctions.create(user, body);
  }

  /**
   * Bids require an Idempotency-Key: a client that lost the response (the
   * classic "did my bid go through?" on a flaky connection) retries with the
   * same key and gets the original bid back instead of bidding twice.
   */
  @Post(':id/bids')
  @UseGuards(SessionGuard)
  @Throttle({ default: { limit: 30, ttl: 10_000 } })
  async placeBid(
    @Param('id', AuctionIdPipe) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(placeBidSchema)) body: PlaceBidInput,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PlaceBidResultDto> {
    if (!idempotencyKey || !IDEMPOTENCY_KEY.test(idempotencyKey)) {
      throw new BadRequestException({
        code: ErrorCode.IdempotencyKeyRequired,
        message: 'Send an Idempotency-Key header: 8 to 100 letters, digits, "-" or "_"',
      });
    }
    const result = await this.auctions.placeBid(id, user, body.amountCents, idempotencyKey);
    res.status(result.replayed ? 200 : 201);
    return result;
  }
}

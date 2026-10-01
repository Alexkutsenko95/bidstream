import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AuctionCloser } from './auction-closer.service.js';
import { AuctionQueries } from './auction.queries.js';
import { AuctionsController } from './auctions.controller.js';
import { AuctionsService } from './auctions.service.js';

@Module({
  imports: [AuthModule],
  controllers: [AuctionsController],
  providers: [AuctionsService, AuctionQueries, AuctionCloser],
  exports: [AuctionQueries, AuctionCloser],
})
export class AuctionsModule {}

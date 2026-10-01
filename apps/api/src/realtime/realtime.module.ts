import { Module } from '@nestjs/common';
import { AuctionsModule } from '../auctions/auctions.module.js';
import { AuctionEventsListener } from './auction-events.listener.js';
import { RealtimeGateway } from './realtime.gateway.js';

@Module({
  imports: [AuctionsModule],
  providers: [RealtimeGateway, AuctionEventsListener],
})
export class RealtimeModule {}

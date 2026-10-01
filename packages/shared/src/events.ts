import type { AuctionLiveState, BidDto } from './auction.js';

/**
 * The socket is read-only: every change goes through HTTP, and the socket
 * only tells watchers that something already committed. One write path,
 * one place to validate.
 */
export const ClientEvent = {
  WatchAuction: 'auction.watch',
  UnwatchAuction: 'auction.unwatch',
  WatchLobby: 'lobby.watch',
  UnwatchLobby: 'lobby.unwatch',
} as const;

export const ServerEvent = {
  AuctionUpdated: 'auction.updated',
  AuctionCreated: 'auction.created',
  /**
   * The server may have missed events (its database listener reconnected).
   * Clients drop what they hold and refetch.
   */
  Resync: 'resync',
} as const;

export type AuctionUpdateReason = 'bid' | 'closed';

export interface AuctionUpdatedEvent {
  reason: AuctionUpdateReason;
  auction: AuctionLiveState;
  /** Present when reason is "bid". */
  bid?: BidDto;
}

export interface AuctionCreatedEvent {
  auctionId: string;
}

export const auctionRoom = (auctionId: string) => `auction:${auctionId}`;
export const LOBBY_ROOM = 'lobby';

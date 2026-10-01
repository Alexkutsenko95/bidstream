import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import pg from 'pg';
import { AuctionQueries } from '../auctions/auction.queries.js';
import { ENV, type Env } from '../config/env.js';
import {
  AUCTION_EVENTS_CHANNEL,
  parseAuctionNotification,
  type AuctionNotification,
} from './auction-events.js';
import { RealtimeGateway } from './realtime.gateway.js';

const MAX_RECONNECT_DELAY_MS = 10_000;

/**
 * Bridges Postgres NOTIFY to this instance's sockets. Every instance runs one,
 * so a bid accepted by instance A reaches watchers connected to instance B
 * without Redis or a message broker: the database that commits the bid is
 * the one that announces it.
 */
@Injectable()
export class AuctionEventsListener implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AuctionEventsListener.name);
  private client: pg.Client | undefined;
  private stopped = false;
  private connectedOnce = false;
  private reconnectDelay = 250;
  private reconnectTimer: NodeJS.Timeout | undefined;
  // Notifications are handled one at a time so watchers see them in commit order.
  private queue: Promise<void> = Promise.resolve();

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly queries: AuctionQueries,
    private readonly gateway: RealtimeGateway,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    await this.client?.end().catch(() => undefined);
    await this.queue;
  }

  private async connect(): Promise<void> {
    const client = new pg.Client({ connectionString: this.env.DATABASE_URL });
    client.on('notification', (message) => {
      if (message.channel !== AUCTION_EVENTS_CHANNEL || !message.payload) return;
      const notification = parseAuctionNotification(message.payload);
      if (!notification) {
        this.logger.warn(`Ignoring malformed notification: ${message.payload}`);
        return;
      }
      this.queue = this.queue.then(() => this.dispatch(notification));
    });
    client.on('error', (error) => this.handleDisconnect(client, error));
    client.on('end', () => this.handleDisconnect(client));

    await client.connect();
    await client.query(`LISTEN ${AUCTION_EVENTS_CHANNEL}`);
    this.client = client;
    this.reconnectDelay = 250;

    // Anything committed while we were deaf is lost to us; tell clients to refetch.
    if (this.connectedOnce) this.gateway.broadcastResync();
    this.connectedOnce = true;
  }

  private handleDisconnect(client: pg.Client, error?: Error): void {
    if (this.stopped || client !== this.client) return;
    this.client = undefined;
    this.logger.warn(
      `Lost the database listener${error ? `: ${error.message}` : ''}; reconnecting`,
    );
    client.end().catch(() => undefined);
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
    this.reconnectTimer = setTimeout(() => {
      this.connect().catch((error: unknown) => {
        this.logger.warn(
          `Reconnect failed: ${error instanceof Error ? error.message : String(error)}`,
        );
        this.scheduleReconnect();
      });
    }, delay);
  }

  private async dispatch(notification: AuctionNotification): Promise<void> {
    try {
      switch (notification.type) {
        case 'created':
          this.gateway.broadcastAuctionCreated({ auctionId: notification.auctionId });
          return;
        case 'bid': {
          const [auction, bid] = await Promise.all([
            this.queries.getLiveState(notification.auctionId),
            this.queries.getBid(notification.bidId),
          ]);
          if (auction && bid) this.gateway.broadcastAuctionUpdated({ reason: 'bid', auction, bid });
          return;
        }
        case 'closed': {
          const auction = await this.queries.getLiveState(notification.auctionId);
          if (auction) this.gateway.broadcastAuctionUpdated({ reason: 'closed', auction });
          return;
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to dispatch ${notification.type} for ${notification.auctionId}`,
        error instanceof Error ? error.stack : error,
      );
    }
  }
}

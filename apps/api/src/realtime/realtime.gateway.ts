import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  auctionRoom,
  ClientEvent,
  LOBBY_ROOM,
  ServerEvent,
  type AuctionCreatedEvent,
  type AuctionUpdatedEvent,
} from '@bidstream/shared';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';

const MAX_WATCHED_AUCTIONS = 20;
const auctionId = z.uuid();

type Ack = { ok: true } | { ok: false; error: string };

/**
 * Read-only fan-out. Anyone may watch, nobody can change anything here:
 * writes go through the HTTP API, which validates and authorises them.
 */
@WebSocketGateway()
export class RealtimeGateway {
  @WebSocketServer()
  private readonly server!: Server;

  @SubscribeMessage(ClientEvent.WatchAuction)
  async watchAuction(@ConnectedSocket() client: Socket, @MessageBody() id: unknown): Promise<Ack> {
    if (!auctionId.safeParse(id).success) return { ok: false, error: 'Invalid auction id' };
    const watched = [...client.rooms].filter((room) => room.startsWith('auction:')).length;
    if (watched >= MAX_WATCHED_AUCTIONS) return { ok: false, error: 'Watching too many auctions' };
    await client.join(auctionRoom(id as string));
    return { ok: true };
  }

  @SubscribeMessage(ClientEvent.UnwatchAuction)
  async unwatchAuction(
    @ConnectedSocket() client: Socket,
    @MessageBody() id: unknown,
  ): Promise<Ack> {
    if (typeof id === 'string') await client.leave(auctionRoom(id));
    return { ok: true };
  }

  @SubscribeMessage(ClientEvent.WatchLobby)
  async watchLobby(@ConnectedSocket() client: Socket): Promise<Ack> {
    await client.join(LOBBY_ROOM);
    return { ok: true };
  }

  @SubscribeMessage(ClientEvent.UnwatchLobby)
  async unwatchLobby(@ConnectedSocket() client: Socket): Promise<Ack> {
    await client.leave(LOBBY_ROOM);
    return { ok: true };
  }

  broadcastAuctionUpdated(event: AuctionUpdatedEvent): void {
    // socket.io delivers once per socket even if it sits in both rooms.
    this.server
      .to(auctionRoom(event.auction.id))
      .to(LOBBY_ROOM)
      .emit(ServerEvent.AuctionUpdated, event);
  }

  broadcastAuctionCreated(event: AuctionCreatedEvent): void {
    this.server.to(LOBBY_ROOM).emit(ServerEvent.AuctionCreated, event);
  }

  broadcastResync(): void {
    this.server.emit(ServerEvent.Resync);
  }
}

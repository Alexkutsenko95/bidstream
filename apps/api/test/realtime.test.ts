import {
  ClientEvent,
  ServerEvent,
  type AuctionCreatedEvent,
  type AuctionUpdatedEvent,
} from '@bidstream/shared';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuctionCloser } from '../src/auctions/auction-closer.service.js';
import {
  bid,
  createAuction,
  createUsers,
  expireAuction,
  resetDatabase,
  startTestApp,
  type TestApp,
  type TestUser,
} from './helpers.js';

function connect(url: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(url, { transports: ['websocket'], forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function nextEvent<T>(socket: Socket, event: string, timeoutMs = 5_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`No "${event}" within ${timeoutMs} ms`)),
      timeoutMs,
    );
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

/**
 * Two API instances share one database, like two pods behind a load balancer.
 * A bid placed through instance A must reach a watcher connected to
 * instance B: that is the job of the LISTEN/NOTIFY bridge.
 */
describe('real-time fan-out across instances', () => {
  let a: TestApp;
  let b: TestApp;
  let seller: TestUser;
  let alice: TestUser;
  let watcher: Socket;

  beforeAll(async () => {
    // Production configuration, rate limiting included: a global HTTP guard
    // once broke every socket subscription, and only showed up with it on.
    const production = { THROTTLE_ENABLED: 'true' } as const;
    [a, b] = await Promise.all([startTestApp(production), startTestApp(production)]);
  });
  afterAll(async () => {
    await Promise.all([a.close(), b.close()]);
  });
  beforeEach(async () => {
    await resetDatabase(a.db);
    [seller, alice] = (await createUsers(a, 2)) as [TestUser, TestUser];
    watcher = await connect(b.url);
  });
  afterEach(() => {
    watcher.disconnect();
  });

  it('announces a bid placed on one instance to watchers of another', async () => {
    const auction = await createAuction(a, seller);
    expect(await watcher.emitWithAck(ClientEvent.WatchAuction, auction.id)).toEqual({ ok: true });

    const received = nextEvent<AuctionUpdatedEvent>(watcher, ServerEvent.AuctionUpdated);
    await bid(a, alice, auction.id, 1_000).expect(201);
    const event = await received;

    expect(event.reason).toBe('bid');
    expect(event.auction).toMatchObject({ id: auction.id, bidCount: 1, currentPriceCents: 1_000 });
    expect(event.bid).toMatchObject({ seq: 1, amountCents: 1_000, bidder: { id: alice.id } });
  });

  it('tells the lobby about new auctions and closed ones', async () => {
    expect(await watcher.emitWithAck(ClientEvent.WatchLobby)).toEqual({ ok: true });

    const created = nextEvent<AuctionCreatedEvent>(watcher, ServerEvent.AuctionCreated);
    const auction = await createAuction(a, seller);
    expect((await created).auctionId).toBe(auction.id);

    await bid(a, alice, auction.id, 1_000).expect(201);
    await expireAuction(a.db, auction.id);

    const closed = new Promise<AuctionUpdatedEvent>((resolve) => {
      watcher.on(ServerEvent.AuctionUpdated, (event: AuctionUpdatedEvent) => {
        if (event.reason === 'closed') resolve(event);
      });
    });
    await a.app.get(AuctionCloser).closeDueAuctions();
    expect((await closed).auction).toMatchObject({
      status: 'closed',
      winner: { id: alice.id },
    });
  });

  it('does not announce bids that were rejected', async () => {
    const auction = await createAuction(a, seller);
    await watcher.emitWithAck(ClientEvent.WatchAuction, auction.id);
    let announced = 0;
    watcher.on(ServerEvent.AuctionUpdated, () => announced++);

    await bid(a, alice, auction.id, 500).expect(409);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(announced).toBe(0);
  });

  it('refuses to watch something that is not an auction id', async () => {
    expect(await watcher.emitWithAck(ClientEvent.WatchAuction, 'drop table')).toEqual({
      ok: false,
      error: 'Invalid auction id',
    });
  });
});

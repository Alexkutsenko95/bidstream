import {
  ClientEvent,
  ServerEvent,
  type AuctionDetailDto,
  type AuctionUpdatedEvent,
} from '@bidstream/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { queryKeys } from '../api/queries';
import { applyToDetail } from './live';
import { getSocket } from './socket';

/**
 * Keeps one auction's cached detail in step with the server. Every
 * (re)connect re-joins the room and refetches: socket.io forgets rooms on
 * reconnect, and anything that happened while we were offline only exists
 * in the snapshot.
 */
export function useLiveAuction(auctionId: string): void {
  const client = useQueryClient();

  useEffect(() => {
    const socket = getSocket();
    const key = queryKeys.auction(auctionId);
    const refetch = () => client.invalidateQueries({ queryKey: key });

    const watch = () => {
      socket.emit(ClientEvent.WatchAuction, auctionId);
    };
    const onConnect = () => {
      watch();
      void refetch();
    };
    const onUpdate = (event: AuctionUpdatedEvent) => {
      if (event.auction.id !== auctionId) return;
      let missed = false;
      client.setQueryData<AuctionDetailDto>(key, (detail) => {
        if (!detail) return detail;
        const update = applyToDetail(detail, event);
        missed = update.missedEvents;
        return update.next;
      });
      if (missed) void refetch();
    };

    if (socket.connected) watch();
    socket.on('connect', onConnect);
    socket.on(ServerEvent.AuctionUpdated, onUpdate);
    socket.on(ServerEvent.Resync, refetch);
    return () => {
      socket.emit(ClientEvent.UnwatchAuction, auctionId);
      socket.off('connect', onConnect);
      socket.off(ServerEvent.AuctionUpdated, onUpdate);
      socket.off(ServerEvent.Resync, refetch);
    };
  }, [auctionId, client]);
}

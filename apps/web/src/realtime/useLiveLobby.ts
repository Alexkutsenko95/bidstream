import { ClientEvent, ServerEvent, type AuctionUpdatedEvent } from '@bidstream/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { queryKeys, type AuctionList } from '../api/queries';
import { applyToList } from './live';
import { getSocket } from './socket';

/** Live prices and clocks for the auction lists, plus new and finished auctions. */
export function useLiveLobby(): void {
  const client = useQueryClient();

  useEffect(() => {
    const socket = getSocket();
    const refetchAll = () => client.invalidateQueries({ queryKey: ['auctions'] });

    const watch = () => {
      socket.emit(ClientEvent.WatchLobby);
    };
    const onConnect = () => {
      watch();
      void refetchAll();
    };
    const onCreated = () => client.invalidateQueries({ queryKey: queryKeys.auctions('open') });
    const onUpdate = (event: AuctionUpdatedEvent) => {
      if (event.reason === 'closed') {
        // Moves from one list to the other; both reorder, so ask the server.
        void refetchAll();
        return;
      }
      client.setQueryData<AuctionList>(queryKeys.auctions('open'), (list) =>
        list ? { ...list, items: applyToList(list.items, event) } : list,
      );
    };

    if (socket.connected) watch();
    socket.on('connect', onConnect);
    socket.on(ServerEvent.AuctionCreated, onCreated);
    socket.on(ServerEvent.AuctionUpdated, onUpdate);
    socket.on(ServerEvent.Resync, refetchAll);
    return () => {
      socket.emit(ClientEvent.UnwatchLobby);
      socket.off('connect', onConnect);
      socket.off(ServerEvent.AuctionCreated, onCreated);
      socket.off(ServerEvent.AuctionUpdated, onUpdate);
      socket.off(ServerEvent.Resync, refetchAll);
    };
  }, [client]);
}

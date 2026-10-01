import { useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';

let socket: Socket | undefined;

/** One connection per tab, opened on first use. Same origin: the dev proxy and nginx route it. */
export function getSocket(): Socket {
  socket ??= io({ path: '/socket.io', transports: ['websocket'] });
  return socket;
}

export type ConnectionState = 'connected' | 'connecting';

function subscribe(listener: () => void): () => void {
  const s = getSocket();
  s.on('connect', listener);
  s.on('disconnect', listener);
  s.io.on('reconnect_attempt', listener);
  return () => {
    s.off('connect', listener);
    s.off('disconnect', listener);
    s.io.off('reconnect_attempt', listener);
  };
}

export function useConnectionState(): ConnectionState {
  return useSyncExternalStore(
    subscribe,
    () => (getSocket().connected ? 'connected' : 'connecting'),
    () => 'connecting',
  );
}

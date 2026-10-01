import { useSyncExternalStore } from 'react';

/**
 * Countdowns are measured against the server's clock, not the visitor's.
 * A laptop that runs two minutes fast should not show an auction as ended
 * while it still takes bids.
 */
let offsetMs = 0;
let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

export function syncServerClock(serverNowIso: string): void {
  const serverNow = Date.parse(serverNowIso);
  if (Number.isFinite(serverNow)) offsetMs = serverNow - Date.now();
}

export function serverTime(): number {
  return Date.now() + offsetMs;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // One shared ticker for every countdown on the page, alive only while needed.
  timer ??= setInterval(() => {
    now = serverTime();
    for (const notify of listeners) notify();
  }, 250);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

function getSnapshot(): number {
  // With no ticker running the cached value can be minutes old; refresh it,
  // but only in coarse steps so repeated reads within one render agree.
  if (!timer) {
    const current = serverTime();
    if (current - now > 250) now = current;
  }
  return now;
}

/** Server time, re-rendering about four times a second. */
export function useServerNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Test seam: pins the clock. */
export function setClockForTests(serverNow: number, offset = 0): void {
  now = serverNow;
  offsetMs = offset;
}

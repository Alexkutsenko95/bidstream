import type { AuctionStatus } from '@bidstream/shared';
import { useState } from 'react';
import { useServerNow } from '../lib/clock';
import { formatRemaining } from '../lib/format';
import styles from './Countdown.module.css';

interface CountdownProps {
  endsAt: string;
  status: AuctionStatus;
  size?: 'small' | 'large';
}

const URGENT_MS = 60_000;
const EXTENDED_NOTICE_MS = 4_000;

export function Countdown({ endsAt, status, size = 'small' }: CountdownProps) {
  const now = useServerNow();
  const end = Date.parse(endsAt);

  // A later end than before means a late bid triggered anti-sniping. Tracking
  // the previous value in state (adjusted during render) avoids an effect.
  const [seenEnd, setSeenEnd] = useState(end);
  const [extendedUntil, setExtendedUntil] = useState<number | null>(null);
  if (end !== seenEnd) {
    setSeenEnd(end);
    if (end > seenEnd) setExtendedUntil(now + EXTENDED_NOTICE_MS);
  }

  const remaining = end - now;
  const ended = status === 'closed' || remaining <= 0;
  const urgent = !ended && remaining < URGENT_MS;
  const extended = !ended && extendedUntil !== null && now < extendedUntil;

  return (
    <span
      className={styles.countdown}
      data-size={size}
      data-urgent={urgent || undefined}
      data-ended={ended || undefined}
    >
      {ended ? (
        status === 'closed' ? (
          'Ended'
        ) : (
          'Closing…'
        )
      ) : (
        <>
          <span className={styles.label}>Ends in</span>{' '}
          <time dateTime={endsAt} className={styles.time}>
            {formatRemaining(remaining)}
          </time>
        </>
      )}
      {extended && (
        <span className={styles.extended} role="status">
          +time
        </span>
      )}
    </span>
  );
}

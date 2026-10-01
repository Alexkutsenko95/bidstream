import { formatMoney, type BidDto } from '@bidstream/shared';
import { formatTime } from '../lib/format';
import ui from '../styles/ui.module.css';
import styles from './BidFeed.module.css';

interface BidFeedProps {
  bids: BidDto[];
  currentUserId: string | undefined;
}

export function BidFeed({ bids, currentUserId }: BidFeedProps) {
  if (bids.length === 0) {
    return <p className={styles.empty}>No bids yet. The first one sets the pace.</p>;
  }
  return (
    <ol className={styles.feed} aria-label="Bid history, newest first">
      {bids.map((bid, index) => {
        const mine = bid.bidder.id === currentUserId;
        return (
          <li key={bid.id} className={styles.row} data-leading={index === 0 || undefined}>
            <span className={styles.seq}>#{bid.seq}</span>
            <span className={styles.bidder}>
              {bid.bidder.displayName}
              {mine && <span className={styles.you}>you</span>}
            </span>
            <span className={`${ui.money} ${styles.amount}`}>{formatMoney(bid.amountCents)}</span>
            <time className={styles.time} dateTime={bid.createdAt}>
              {formatTime(bid.createdAt)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

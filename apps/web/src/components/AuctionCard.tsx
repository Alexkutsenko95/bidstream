import { formatMoney, type AuctionDto } from '@bidstream/shared';
import { Link } from 'react-router';
import ui from '../styles/ui.module.css';
import styles from './AuctionCard.module.css';
import { Countdown } from './Countdown';

export function AuctionCard({ auction }: { auction: AuctionDto }) {
  const closed = auction.status === 'closed';
  return (
    <Link to={`/auctions/${auction.id}`} className={`${ui.card} ${styles.card}`}>
      <div className={styles.top}>
        <span className={`${ui.badge} ${closed ? ui.badgeEnded : ui.badgeLive}`}>
          {closed ? 'Ended' : 'Live'}
        </span>
        <Countdown endsAt={auction.endsAt} status={auction.status} />
      </div>
      <h3 className={styles.title}>{auction.title}</h3>
      <p className={styles.seller}>by {auction.seller.displayName}</p>
      <div className={styles.bottom}>
        <div>
          <div className={styles.caption}>
            {closed ? 'Final price' : auction.bidCount > 0 ? 'Current bid' : 'Starting at'}
          </div>
          {/* Keyed on the price so each change replays a short highlight. */}
          <div key={auction.currentPriceCents} className={`${ui.money} ${styles.price}`}>
            {formatMoney(auction.currentPriceCents)}
          </div>
        </div>
        <div className={styles.meta}>
          {auction.bidCount === 1 ? '1 bid' : `${auction.bidCount} bids`}
          {closed && auction.winner && <div>won by {auction.winner.displayName}</div>}
        </div>
      </div>
    </Link>
  );
}

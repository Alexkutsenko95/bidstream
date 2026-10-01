import { ANTI_SNIPE_WINDOW_MS, formatMoney } from '@bidstream/shared';
import { Link, useParams } from 'react-router';
import { ApiError } from '../api/client';
import { useAuction, useSession } from '../api/queries';
import { BidFeed } from '../components/BidFeed';
import { BidForm } from '../components/BidForm';
import { Countdown } from '../components/Countdown';
import { formatDateTime } from '../lib/format';
import { errorMessage } from '../lib/forms';
import { useLiveAuction } from '../realtime/useLiveAuction';
import ui from '../styles/ui.module.css';
import { NotFoundPage } from './NotFoundPage';
import styles from './pages.module.css';

export function AuctionPage() {
  const { id = '' } = useParams();
  const query = useAuction(id);
  const session = useSession();
  useLiveAuction(id);

  if (query.isPending) {
    return (
      <div className={styles.detail} aria-busy="true">
        <div className={styles.skeleton} />
        <div className={styles.skeleton} />
      </div>
    );
  }

  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundPage />;
    return (
      <div className={`${ui.card} ${styles.empty}`}>
        <p className={styles.emptyTitle}>Could not load this auction</p>
        <p className={styles.muted}>{errorMessage(query.error)}</p>
        <button
          type="button"
          className={`${ui.button} ${ui.secondary}`}
          onClick={() => void query.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }

  const { auction, bids } = query.data;
  const user = session.data;
  const closed = auction.status === 'closed';
  const hasBid = !!user && bids.some((bid) => bid.bidder.id === user.id);

  return (
    <>
      <Link to={closed ? '/?status=closed' : '/'} className={styles.back}>
        ← All auctions
      </Link>
      <div className={styles.detail}>
        <article>
          <h1 className={styles.detailTitle}>{auction.title}</h1>
          <p className={styles.byline}>
            Listed by {auction.seller.displayName} · {formatDateTime(auction.createdAt)}
          </p>
          {auction.description && <p className={styles.description}>{auction.description}</p>}

          <section className={`${ui.card} ${styles.section}`} aria-labelledby="bids-title">
            <h2 id="bids-title" className={styles.sectionTitle}>
              Bids · {auction.bidCount}
            </h2>
            <BidFeed bids={bids} currentUserId={user?.id} />
          </section>
        </article>

        <aside className={`${ui.card} ${styles.panel}`} aria-label="Bidding">
          <div className={styles.panelTop}>
            <span className={`${ui.badge} ${closed ? ui.badgeEnded : ui.badgeLive}`}>
              {closed ? 'Ended' : 'Live'}
            </span>
            {closed && auction.closedAt && (
              <span className={styles.muted}>{formatDateTime(auction.closedAt)}</span>
            )}
          </div>

          <div aria-live="polite">
            <div className={styles.priceCaption}>
              {closed ? 'Final price' : auction.bidCount > 0 ? 'Current bid' : 'Starting price'}
            </div>
            <div key={auction.currentPriceCents} className={`${ui.money} ${styles.price}`}>
              {formatMoney(auction.currentPriceCents)}
            </div>
            <div className={styles.leader}>
              {auction.leadingBidder
                ? `${closed ? 'Winner' : 'Leading'}: ${auction.leadingBidder.displayName}`
                : 'No bids yet'}
            </div>
          </div>

          {!closed && <Countdown endsAt={auction.endsAt} status={auction.status} size="large" />}

          <BidForm auction={auction} user={user} hasBid={hasBid} />

          <div className={styles.rules}>
            <span>Minimum raise: {formatMoney(auction.minIncrementCents)}</span>
            <span>
              A bid in the last {ANTI_SNIPE_WINDOW_MS / 1000} seconds extends the end, so nobody
              wins by sniping.
            </span>
          </div>
        </aside>
      </div>
    </>
  );
}

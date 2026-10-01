import type { AuctionStatus } from '@bidstream/shared';
import { Link, useSearchParams } from 'react-router';
import { useAuctions, useSession } from '../api/queries';
import { AuctionCard } from '../components/AuctionCard';
import { errorMessage } from '../lib/forms';
import { useLiveLobby } from '../realtime/useLiveLobby';
import ui from '../styles/ui.module.css';
import styles from './pages.module.css';

const TABS: { status: AuctionStatus; label: string }[] = [
  { status: 'open', label: 'Live' },
  { status: 'closed', label: 'Ended' },
];

export function LobbyPage() {
  const [params, setParams] = useSearchParams();
  const status: AuctionStatus = params.get('status') === 'closed' ? 'closed' : 'open';
  const auctions = useAuctions(status);
  const session = useSession();
  useLiveLobby();

  return (
    <>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>
            {status === 'open' ? 'Live auctions' : 'Ended auctions'}
          </h1>
          <p className={styles.pageSubtitle}>
            Prices and clocks update in real time. No refresh button needed.
          </p>
        </div>
        <div className={styles.tabs} role="tablist" aria-label="Auction status">
          {TABS.map((tab) => (
            <button
              key={tab.status}
              type="button"
              role="tab"
              aria-selected={status === tab.status}
              className={styles.tab}
              onClick={() => setParams(tab.status === 'open' ? {} : { status: tab.status })}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {auctions.isPending ? (
        <div className={styles.grid} aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={styles.skeleton} />
          ))}
        </div>
      ) : auctions.isError ? (
        <div className={`${ui.card} ${styles.empty}`}>
          <p className={styles.emptyTitle}>Could not load auctions</p>
          <p className={styles.muted}>{errorMessage(auctions.error)}</p>
          <button
            type="button"
            className={`${ui.button} ${ui.secondary}`}
            onClick={() => void auctions.refetch()}
          >
            Try again
          </button>
        </div>
      ) : auctions.data.items.length === 0 ? (
        <div className={`${ui.card} ${styles.empty}`}>
          <p className={styles.emptyTitle}>
            {status === 'open' ? 'Nothing on the block right now' : 'No finished auctions yet'}
          </p>
          {status === 'open' && (
            <Link
              to={session.data ? '/auctions/new' : '/register'}
              className={`${ui.button} ${ui.primary}`}
            >
              Start the first auction
            </Link>
          )}
        </div>
      ) : (
        <div className={styles.grid}>
          {auctions.data.items.map((auction) => (
            <AuctionCard key={auction.id} auction={auction} />
          ))}
        </div>
      )}
    </>
  );
}

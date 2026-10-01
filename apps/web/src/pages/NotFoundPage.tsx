import { Link } from 'react-router';
import ui from '../styles/ui.module.css';
import styles from './pages.module.css';

export function NotFoundPage() {
  return (
    <div className={`${ui.card} ${styles.empty}`}>
      <p className={styles.emptyTitle}>Nothing here</p>
      <p className={styles.muted}>This auction does not exist, or the link is broken.</p>
      <Link to="/" className={`${ui.button} ${ui.secondary}`}>
        Back to auctions
      </Link>
    </div>
  );
}

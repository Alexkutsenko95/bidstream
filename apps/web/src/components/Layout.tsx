import { Suspense } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useLogout, useSession } from '../api/queries';
import { useConnectionState } from '../realtime/socket';
import ui from '../styles/ui.module.css';
import styles from './Layout.module.css';

function ConnectionBadge() {
  const state = useConnectionState();
  return (
    <span className={styles.connection} data-state={state} role="status">
      <span className={styles.dot} aria-hidden="true" />
      {state === 'connected' ? 'Live' : 'Reconnecting…'}
    </span>
  );
}

function SessionMenu() {
  const session = useSession();
  const logout = useLogout();
  const navigate = useNavigate();

  if (session.isPending) return <span className={styles.sessionPlaceholder} />;

  if (!session.data) {
    return (
      <div className={styles.session}>
        <Link to="/login" className={`${ui.button} ${ui.ghost} ${ui.small}`}>
          Sign in
        </Link>
        <Link to="/register" className={`${ui.button} ${ui.primary} ${ui.small}`}>
          Create account
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.session}>
      <Link to="/auctions/new" className={`${ui.button} ${ui.primary} ${ui.small}`}>
        Sell an item
      </Link>
      <span className={styles.user} title={session.data.email}>
        {session.data.displayName}
      </span>
      <button
        type="button"
        className={`${ui.button} ${ui.ghost} ${ui.small}`}
        disabled={logout.isPending}
        onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/') })}
      >
        Sign out
      </button>
    </div>
  );
}

export function Layout() {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link to="/" className={styles.brand} aria-label="Bidstream home">
            <img src="/favicon.svg" alt="" width={28} height={28} />
            <span>Bidstream</span>
          </Link>
          <nav className={styles.nav} aria-label="Main">
            <NavLink
              to="/"
              end
              className={({ isActive }) => (isActive ? styles.active : undefined)}
            >
              Auctions
            </NavLink>
          </nav>
          <ConnectionBadge />
          <SessionMenu />
        </div>
      </header>
      <main className={styles.main}>
        {/* Lazily loaded pages are a few kilobytes; a blank moment beats a spinner flash. */}
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
      <footer className={styles.footer}>
        Bidstream · a portfolio project: NestJS, PostgreSQL, React and a lot of care about race
        conditions.
      </footer>
    </div>
  );
}

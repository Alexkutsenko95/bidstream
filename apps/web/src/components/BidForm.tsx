import {
  centsToInput,
  ErrorCode,
  formatMoney,
  parseMoneyToCents,
  type AuctionDetailDto,
  type AuctionDto,
  type UserDto,
} from '@bidstream/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError, NetworkError } from '../api/client';
import { queryKeys, usePlaceBid } from '../api/queries';
import { IdempotencyKey } from '../lib/idempotency';
import { applyToDetail } from '../realtime/live';
import ui from '../styles/ui.module.css';
import styles from './BidForm.module.css';

interface BidFormProps {
  auction: AuctionDto;
  user: UserDto | null | undefined;
  /** Whether this user has bid on the auction before, to tell "outbid" from "not started". */
  hasBid: boolean;
}

/** A retry may duplicate the bid only if the server never decided on it. */
function isAmbiguous(error: unknown): boolean {
  return error instanceof NetworkError || (error instanceof ApiError && error.status >= 500);
}

export function BidForm({ auction, user, hasBid }: BidFormProps) {
  const location = useLocation();
  const client = useQueryClient();
  const placeBid = usePlaceBid(auction.id);
  const inputId = useId();
  const [key] = useState(() => new IdempotencyKey());
  // null means "untouched": the field then follows the minimum as it moves.
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (auction.status === 'closed') {
    return (
      <div className={styles.closed}>
        {auction.winner ? (
          <>
            Won by <strong>{auction.winner.displayName}</strong> for{' '}
            <strong>{formatMoney(auction.currentPriceCents)}</strong>.
          </>
        ) : (
          'Ended without bids.'
        )}
      </div>
    );
  }

  if (!user) {
    return (
      <div className={styles.prompt}>
        <Link
          to={`/login?next=${encodeURIComponent(location.pathname)}`}
          className={`${ui.button} ${ui.primary} ${ui.wide}`}
        >
          Sign in to bid
        </Link>
      </div>
    );
  }

  if (user.id === auction.seller.id) {
    return <div className={styles.prompt}>This is your auction. Watch the bids come in.</div>;
  }

  const min = auction.nextMinBidCents;
  const value = draft ?? centsToInput(min);
  const leading = auction.leadingBidder?.id === user.id;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const amountCents = parseMoneyToCents(value);
    if (amountCents === null) {
      setError('Enter an amount like 25 or 25.50');
      return;
    }
    if (amountCents < min) {
      setError(`Bid at least ${formatMoney(min)}`);
      return;
    }

    placeBid.mutate(
      { amountCents, idempotencyKey: key.get() },
      {
        onSuccess: (result) => {
          key.settle();
          setDraft(null);
          if (result.replayed) setNotice('That bid had already gone through. Nothing was doubled.');
          // The confirmed answer, not a guess: apply it now rather than wait for the socket.
          client.setQueryData<AuctionDetailDto>(queryKeys.auction(auction.id), (detail) =>
            detail
              ? applyToDetail(detail, { reason: 'bid', auction: result.auction, bid: result.bid })
                  .next
              : detail,
          );
        },
        onError: (failure) => {
          if (isAmbiguous(failure)) {
            // Keep the key: pressing Bid again is safe and cannot place it twice.
            setError(
              'Connection trouble: we could not confirm your bid. Press Bid again; it will not be placed twice.',
            );
            return;
          }
          key.settle();
          if (failure instanceof ApiError && failure.code === ErrorCode.BidTooLow) {
            const next = (failure.details as { minBidCents?: number } | undefined)?.minBidCents;
            setDraft(null);
            setError(next ? `Outbid. The minimum is now ${formatMoney(next)}.` : failure.message);
            return;
          }
          setError(failure instanceof Error ? failure.message : 'Bid failed');
        },
      },
    );
  };

  const quickPicks = [min, min + auction.minIncrementCents, min + auction.minIncrementCents * 5];

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {leading ? (
        <p className={styles.leading} role="status">
          You are the highest bidder
        </p>
      ) : (
        hasBid && (
          <p className={styles.outbid} role="status">
            You have been outbid
          </p>
        )
      )}

      <label htmlFor={inputId} className={ui.label}>
        Your bid
      </label>
      <div className={styles.row}>
        <div className={styles.inputWrap}>
          <span className={styles.currency} aria-hidden="true">
            $
          </span>
          <input
            id={inputId}
            className={`${ui.input} ${ui.money} ${styles.input}`}
            inputMode="decimal"
            autoComplete="off"
            value={value}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${inputId}-hint`}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className={`${ui.button} ${ui.primary}`}
          disabled={placeBid.isPending}
        >
          {placeBid.isPending ? 'Placing…' : 'Bid'}
        </button>
      </div>
      <p id={`${inputId}-hint`} className={ui.hint}>
        Minimum {formatMoney(min)}
      </p>

      <div className={styles.quick} aria-label="Quick amounts">
        {quickPicks.map((cents) => (
          <button
            key={cents}
            type="button"
            className={`${ui.button} ${ui.secondary} ${ui.small}`}
            onClick={() => setDraft(centsToInput(cents))}
          >
            {formatMoney(cents)}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {error && <p className={styles.error}>{error}</p>}
        {notice && <p className={styles.notice}>{notice}</p>}
      </div>
    </form>
  );
}

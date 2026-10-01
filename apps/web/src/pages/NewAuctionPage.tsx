import { createAuctionSchema, parseMoneyToCents } from '@bidstream/shared';
import { useId, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useCreateAuction, useSession } from '../api/queries';
import { errorMessage, validate, type FieldErrors } from '../lib/forms';
import ui from '../styles/ui.module.css';
import styles from './pages.module.css';

const DURATIONS = [
  { minutes: 1, label: '1 minute (great for a demo)' },
  { minutes: 5, label: '5 minutes' },
  { minutes: 15, label: '15 minutes' },
  { minutes: 60, label: '1 hour' },
  { minutes: 24 * 60, label: '1 day' },
  { minutes: 3 * 24 * 60, label: '3 days' },
  { minutes: 7 * 24 * 60, label: '7 days' },
];

export function NewAuctionPage() {
  const session = useSession();
  const create = useCreateAuction();
  const navigate = useNavigate();
  const id = useId();
  const [errors, setErrors] = useState<FieldErrors>({});

  if (session.isPending) return null;
  if (!session.data) return <Navigate to="/login?next=/auctions/new" replace />;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const money = (name: string) => parseMoneyToCents(String(form.get(name) ?? '')) ?? Number.NaN;
    const result = validate(createAuctionSchema, {
      title: form.get('title'),
      description: form.get('description'),
      startingPriceCents: money('startingPrice'),
      minIncrementCents: money('minIncrement'),
      durationMinutes: Number(form.get('duration')),
    });
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    create.mutate(result.data, {
      onSuccess: (auction) => navigate(`/auctions/${auction.id}`),
    });
  };

  const fieldError = (name: string, message = errors[name]) =>
    message ? (
      <span id={`${id}-${name}-error`} className={ui.fieldError}>
        {message}
      </span>
    ) : null;

  return (
    <section className={`${ui.card} ${styles.formCard} ${styles.formWide}`}>
      <h1 className={styles.formTitle}>Sell an item</h1>
      <p className={styles.pageSubtitle}>Set a starting price and a clock. Bidders do the rest.</p>

      <form className={styles.form} onSubmit={submit} noValidate>
        <div className={ui.field}>
          <label htmlFor={`${id}-title`} className={ui.label}>
            Title
          </label>
          <input
            id={`${id}-title`}
            name="title"
            className={ui.input}
            maxLength={120}
            placeholder="Zenit-E film camera, 1978"
            aria-invalid={!!errors.title || undefined}
            aria-describedby={errors.title ? `${id}-title-error` : undefined}
          />
          {fieldError('title')}
        </div>

        <div className={ui.field}>
          <label htmlFor={`${id}-description`} className={ui.label}>
            Description <span className={ui.hint}>(optional)</span>
          </label>
          <textarea
            id={`${id}-description`}
            name="description"
            className={ui.input}
            maxLength={2000}
            placeholder="Condition, what is included, how it ships."
          />
        </div>

        <div className={styles.twoColumns}>
          <div className={ui.field}>
            <label htmlFor={`${id}-start`} className={ui.label}>
              Starting price, $
            </label>
            <input
              id={`${id}-start`}
              name="startingPrice"
              className={`${ui.input} ${ui.money}`}
              inputMode="decimal"
              defaultValue="10.00"
              aria-invalid={!!errors.startingPriceCents || undefined}
            />
            {fieldError('startingPriceCents', errors.startingPriceCents && 'Enter at least $1.00')}
          </div>
          <div className={ui.field}>
            <label htmlFor={`${id}-increment`} className={ui.label}>
              Minimum raise, $
            </label>
            <input
              id={`${id}-increment`}
              name="minIncrement"
              className={`${ui.input} ${ui.money}`}
              inputMode="decimal"
              defaultValue="1.00"
              aria-invalid={!!errors.minIncrementCents || undefined}
            />
            {fieldError('minIncrementCents', errors.minIncrementCents && 'Enter at least $0.01')}
          </div>
        </div>

        <div className={ui.field}>
          <label htmlFor={`${id}-duration`} className={ui.label}>
            Duration
          </label>
          <select
            id={`${id}-duration`}
            name="duration"
            className={ui.input}
            defaultValue={DURATIONS[1]!.minutes}
          >
            {DURATIONS.map((d) => (
              <option key={d.minutes} value={d.minutes}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        {create.isError && (
          <p className={ui.alert} role="alert">
            {errorMessage(create.error)}
          </p>
        )}

        <button
          type="submit"
          className={`${ui.button} ${ui.primary} ${ui.wide}`}
          disabled={create.isPending}
        >
          {create.isPending ? 'Starting…' : 'Start auction'}
        </button>
      </form>
    </section>
  );
}

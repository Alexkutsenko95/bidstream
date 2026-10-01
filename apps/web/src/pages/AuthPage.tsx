import { ErrorCode, loginSchema, registerSchema } from '@bidstream/shared';
import { useId, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../api/client';
import { useLogin, useRegister, useSession } from '../api/queries';
import { errorMessage, validate, type FieldErrors } from '../lib/forms';
import ui from '../styles/ui.module.css';
import styles from './pages.module.css';

type Mode = 'login' | 'register';

/** Only same-site paths: an open redirect would let a link send people anywhere after sign-in. */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export function AuthPage({ mode }: { mode: Mode }) {
  const session = useSession();
  const login = useLogin();
  const register = useRegister();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const id = useId();
  const [errors, setErrors] = useState<FieldErrors>({});
  const next = safeNext(params.get('next'));
  const mutation = mode === 'login' ? login : register;

  if (session.data) return <Navigate to={next} replace />;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const onSuccess = () => navigate(next, { replace: true });
    const onError = (error: Error) => {
      if (error instanceof ApiError && error.code === ErrorCode.EmailTaken) {
        setErrors({ email: error.message });
      }
    };

    if (mode === 'login') {
      const result = validate(loginSchema, form);
      setErrors(result.errors ?? {});
      if (result.data) login.mutate(result.data, { onSuccess, onError });
    } else {
      const result = validate(registerSchema, form);
      setErrors(result.errors ?? {});
      if (result.data) register.mutate(result.data, { onSuccess, onError });
    }
  };

  const field = (name: string, label: string, type: string, autoComplete: string) => (
    <div className={ui.field}>
      <label htmlFor={`${id}-${name}`} className={ui.label}>
        {label}
      </label>
      <input
        id={`${id}-${name}`}
        name={name}
        type={type}
        autoComplete={autoComplete}
        className={ui.input}
        aria-invalid={!!errors[name] || undefined}
        aria-describedby={errors[name] ? `${id}-${name}-error` : undefined}
      />
      {errors[name] && (
        <span id={`${id}-${name}-error`} className={ui.fieldError}>
          {errors[name]}
        </span>
      )}
    </div>
  );

  const generalError =
    mutation.isError &&
    !(mutation.error instanceof ApiError && mutation.error.code === ErrorCode.EmailTaken)
      ? errorMessage(mutation.error)
      : null;

  return (
    <section className={`${ui.card} ${styles.formCard}`}>
      <h1 className={styles.formTitle}>
        {mode === 'login' ? 'Welcome back' : 'Create an account'}
      </h1>
      <p className={styles.pageSubtitle}>
        {mode === 'login'
          ? 'Sign in to bid and sell.'
          : 'It takes ten seconds. Then bid on anything.'}
      </p>

      <form className={styles.form} onSubmit={submit} noValidate>
        {mode === 'register' && field('displayName', 'Display name', 'text', 'nickname')}
        {field('email', 'Email', 'email', 'email')}
        {field(
          'password',
          'Password',
          'password',
          mode === 'login' ? 'current-password' : 'new-password',
        )}

        {generalError && (
          <p className={ui.alert} role="alert">
            {generalError}
          </p>
        )}

        <button
          type="submit"
          className={`${ui.button} ${ui.primary} ${ui.wide}`}
          disabled={mutation.isPending}
        >
          {mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>

      <p className={styles.switch}>
        {mode === 'login' ? (
          <>
            New here?{' '}
            <Link to={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <Link to={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
          </>
        )}
      </p>
    </section>
  );
}

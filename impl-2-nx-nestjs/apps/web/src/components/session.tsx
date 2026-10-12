import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { meQuery } from '../lib/queries';
import { Card, linkButton, PageTitle } from './ui';

export const signInUrl = (returnTo?: string): string =>
  `/api/auth/google/login${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`;

export function Loading() {
  return (
    <p className="text-sm text-muted" data-testid="loading">
      Loading…
    </p>
  );
}

export function SignInCard({
  returnTo,
  error,
}: {
  returnTo?: string;
  error?: string | undefined;
}) {
  return (
    <div className="mx-auto max-w-md" data-testid="sign-in">
      <PageTitle sub="Expense management for teams.">
        Welcome to TeamSpend
      </PageTitle>
      <Card>
        {error ? (
          <p
            role="alert"
            className="mb-4 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger"
            data-testid="sign-in-error"
          >
            {SIGN_IN_ERRORS[error] ?? 'Sign-in failed. Please try again.'}
          </p>
        ) : null}
        <a
          href={signInUrl(returnTo)}
          className={linkButton({}, 'w-full')}
          data-testid="sign-in-google"
        >
          Continue with Google
        </a>
      </Card>
    </div>
  );
}

const SIGN_IN_ERRORS: Record<string, string> = {
  denied: 'You cancelled the sign-in.',
  email_unverified: 'Your Google email address is not verified.',
  email_missing: 'Google did not share an email address.',
  email_in_use:
    'That email belongs to an account that uses a different Google login.',
};

/** Renders its children for signed-in users, the sign-in card otherwise. */
export function RequireSession({
  children,
}: {
  children: (me: NonNullable<ReturnType<typeof useMe>['data']>) => ReactNode;
}) {
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (me.isError)
    return <p role="alert">Something went wrong. Reload the page.</p>;
  if (!me.data)
    return (
      <SignInCard
        returnTo={window.location.pathname + window.location.search}
      />
    );
  return <>{children(me.data)}</>;
}

export const useMe = () => useQuery(meQuery);

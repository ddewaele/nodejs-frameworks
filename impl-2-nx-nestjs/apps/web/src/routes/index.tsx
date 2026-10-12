import { createFileRoute, Link } from '@tanstack/react-router';
import { Loading, SignInCard, useMe } from '../components/session';
import { Card, linkButton, PageTitle } from '../components/ui';

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): { error?: string } =>
    typeof search.error === 'string' ? { error: search.error } : {},
  component: Home,
});

function Home() {
  const me = useMe();
  const { error } = Route.useSearch();
  if (me.isPending) return <Loading />;
  if (!me.data) return <SignInCard error={error} />;

  return (
    <div data-testid="home">
      <PageTitle sub={`Signed in as ${me.data.email}`}>
        Your organisations
      </PageTitle>
      {me.data.orgs.length === 0 ? (
        <Card className="text-center" data-testid="no-orgs">
          <p className="text-sm text-muted">
            You are not a member of any organisation yet.
          </p>
          <Link to="/orgs/new" className={linkButton({}, 'mt-4')}>
            Create an organisation
          </Link>
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {me.data.orgs.map((o) => (
            <li key={o.slug}>
              <Link
                to="/o/$slug"
                params={{ slug: o.slug }}
                className="block rounded-lg border border-border bg-surface p-4 hover:border-primary"
              >
                <span className="font-medium">{o.name}</span>
                <span className="mt-1 block text-xs capitalize text-muted">
                  {o.role} · {o.baseCurrency}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

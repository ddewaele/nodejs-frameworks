import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createRootRoute, Link, Outlet } from '@tanstack/react-router';
import { NotFoundPage } from '../components/not-found';
import { useMe } from '../components/session';
import { Button } from '../components/ui';
import { api } from '../lib/api';

export const Route = createRootRoute({
  component: Shell,
  notFoundComponent: NotFoundPage,
});

function Shell() {
  const me = useMe();
  const queryClient = useQueryClient();
  const signOut = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: async () => {
      queryClient.clear();
      window.location.assign('/');
    },
  });

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
          <Link to="/" className="text-lg font-semibold tracking-tight">
            TeamSpend
          </Link>
          {me.data ? (
            <>
              <nav
                aria-label="Organisations"
                className="flex flex-1 flex-wrap items-center gap-1"
                data-testid="org-nav"
              >
                {me.data.orgs.map((o) => (
                  <Link
                    key={o.slug}
                    to="/o/$slug"
                    params={{ slug: o.slug }}
                    data-testid="org-link"
                    data-slug={o.slug}
                    className="rounded-md px-3 py-1.5 text-sm hover:bg-bg [&.active]:bg-bg [&.active]:font-medium"
                  >
                    {o.name}
                  </Link>
                ))}
                <Link
                  to="/orgs/new"
                  className="rounded-md px-3 py-1.5 text-sm text-muted hover:bg-bg"
                >
                  + New organisation
                </Link>
              </nav>
              <div
                className="flex items-center gap-3 text-sm"
                data-testid="user-menu"
              >
                <span className="text-muted" data-testid="user-email">
                  {me.data.email}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => signOut.mutate()}
                  data-testid="sign-out"
                >
                  Sign out
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet } from '@tanstack/react-router';
import { Loading, RequireSession } from '../components/session';
import { NotFoundPage } from '../components/not-found';
import { isStatus } from '../lib/api';
import { orgQuery } from '../lib/queries';

export const Route = createFileRoute('/o/$slug')({
  component: () => <RequireSession>{() => <OrgLayout />}</RequireSession>,
});

function OrgLayout() {
  const { slug } = Route.useParams();
  const org = useQuery(orgQuery(slug));
  if (org.isPending) return <Loading />;
  // Not a member, deleted and never existed all end here, on purpose.
  if (isStatus(org.error, 404)) return <NotFoundPage />;
  if (org.isError)
    return <p role="alert">Something went wrong. Reload the page.</p>;

  const tab =
    'rounded-md px-3 py-1.5 text-sm hover:bg-bg [&.active]:bg-bg [&.active]:font-medium';
  return (
    <div data-testid="org" data-org-slug={org.data.slug}>
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <h1
          className="text-2xl font-semibold tracking-tight"
          data-testid="org-name"
        >
          {org.data.name}
        </h1>
        <span className="text-xs capitalize text-muted" data-testid="org-role">
          {org.data.role} · {org.data.baseCurrency}
        </span>
      </div>
      <nav
        aria-label="Organisation"
        className="mb-6 flex gap-1 border-b border-border pb-2"
      >
        <Link
          to="/o/$slug"
          params={{ slug }}
          activeOptions={{ exact: true }}
          className={tab}
        >
          Overview
        </Link>
        <Link
          to="/o/$slug/settings/members"
          params={{ slug }}
          className={tab}
          data-testid="nav-members"
        >
          Members
        </Link>
      </nav>
      <Outlet />
    </div>
  );
}

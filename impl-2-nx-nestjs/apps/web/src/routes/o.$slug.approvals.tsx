import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { ExpenseListItem } from '@teamspend/shared-contracts';
import { formatMinor } from '@teamspend/domain-expenses';
import { useState } from 'react';
import { Loading, useMe } from '../components/session';
import { Alert, Button, Card, Input } from '../components/ui';
import { api, isStatus } from '../lib/api';
import { approvalsQuery } from '../lib/queries';

export const Route = createFileRoute('/o/$slug/approvals')({
  // `?expense=<id>` narrows the queue to one request: how a notification links here.
  validateSearch: (search: Record<string, unknown>): { expense?: string } =>
    typeof search.expense === 'string' ? { expense: search.expense } : {},
  component: Approvals,
});

function Approvals() {
  const { slug } = Route.useParams();
  const { expense: only } = Route.useSearch();
  const queue = useQuery(approvalsQuery(slug, only));

  if (queue.isPending) return <Loading />;
  if (isStatus(queue.error, 403)) {
    return (
      <Card className="text-sm text-muted" data-testid="approvals-unavailable">
        Approvals are available to approvers and admins.
      </Card>
    );
  }
  if (queue.isError) return <Alert>Could not load the approval queue.</Alert>;

  const { items, total } = queue.data;
  return (
    <div className="space-y-4" data-testid="approvals-page">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Waiting for a decision</h2>
        <span className="text-sm text-muted" data-testid="approvals-count">
          {items.length === total
            ? `${total} waiting`
            : `Showing ${items.length} of ${total}`}
        </span>
      </div>
      {items.length === 0 ? (
        <Card
          className="text-center text-sm text-muted"
          data-testid="approvals-empty"
        >
          Nothing is waiting for you.
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th className="px-4 py-2 font-medium">Expense</th>
                <th className="px-4 py-2 font-medium">Submitted by</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
                <th className="px-4 py-2 font-medium">Decision</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <Row key={item.id} slug={slug} item={item} />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function Row({ slug, item }: { slug: string; item: ExpenseListItem }) {
  const me = useMe();
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const own = me.data?.email === item.ownerEmail;
  const base = `/orgs/${encodeURIComponent(slug)}/expenses/${encodeURIComponent(item.id)}`;
  const done = () => queryClient.invalidateQueries({ queryKey: ['org', slug] });
  const approve = useMutation({
    mutationFn: () => api(`${base}/approve`, { method: 'POST', body: {} }),
    onSuccess: done,
  });
  const reject = useMutation({
    mutationFn: () => api(`${base}/reject`, { method: 'POST', body: { note } }),
    onSuccess: done,
  });
  const busy = approve.isPending || reject.isPending;
  const error = approve.error ?? reject.error;

  return (
    <tr
      className="border-b border-border align-top last:border-0"
      data-testid="approval-row"
      data-expense-id={item.id}
      data-own={own ? 'true' : undefined}
    >
      <td className="px-4 py-2">
        <Link
          to="/o/$slug/expenses/$id"
          params={{ slug, id: item.id }}
          className="font-medium hover:underline"
        >
          {item.merchant}
        </Link>
        <div className="text-muted">
          {item.date} · {item.categoryName}
        </div>
      </td>
      <td className="px-4 py-2">{item.ownerEmail}</td>
      <td className="px-4 py-2 text-right tabular-nums">
        {formatMinor(item.amountMinor, item.currency)}
      </td>
      <td className="px-4 py-2">
        {own ? (
          <p className="mb-1 text-xs text-muted">
            Your own expense: someone else has to decide.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => approve.mutate()}
            disabled={own || busy}
            data-testid="approve-expense"
            title={own ? 'You cannot approve your own expense' : undefined}
          >
            Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRejecting(true)}
            disabled={own || busy}
            data-testid="reject-expense"
          >
            Reject
          </Button>
        </div>
        {rejecting && !own ? (
          <div className="mt-2 flex gap-2">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why? (required)"
              aria-label="Rejection note"
              data-testid="reject-note"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!note.trim() || busy}
              onClick={() => reject.mutate()}
              data-testid="confirm-reject"
            >
              Confirm
            </Button>
          </div>
        ) : null}
        {error ? (
          <p className="mt-1 text-sm text-danger">{error.message}</p>
        ) : null}
      </td>
    </tr>
  );
}

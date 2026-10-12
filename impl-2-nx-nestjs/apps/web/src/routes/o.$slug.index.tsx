import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { formatMinor } from '@teamspend/domain-expenses';
import { StatusBadge } from '../components/status-badge';
import { Loading } from '../components/session';
import { Alert, Card, linkButton } from '../components/ui';
import { myExpensesQuery } from '../lib/queries';

export const Route = createFileRoute('/o/$slug/')({ component: Overview });

function Overview() {
  const { slug } = Route.useParams();
  const expenses = useQuery(myExpensesQuery(slug));

  return (
    <div data-testid="org-home" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">My expenses</h2>
        <Link
          to="/o/$slug/expenses/new"
          params={{ slug }}
          className={linkButton({})}
          data-testid="new-expense"
        >
          New expense
        </Link>
      </div>
      {expenses.isPending ? <Loading /> : null}
      {expenses.isError ? <Alert>Could not load your expenses.</Alert> : null}
      {expenses.data && expenses.data.length === 0 ? (
        <Card className="text-center text-sm text-muted">
          You have no expenses yet.
        </Card>
      ) : null}
      {expenses.data && expenses.data.length > 0 ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th className="px-4 py-2 font-medium">Merchant</th>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">Category</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {expenses.data.map((e) => (
                <tr
                  key={e.id}
                  className="border-b border-border last:border-0"
                  data-testid="expense-row"
                  data-expense-id={e.id}
                >
                  <td className="px-4 py-2">
                    <Link
                      to="/o/$slug/expenses/$id"
                      params={{ slug, id: e.id }}
                      className="font-medium hover:underline"
                    >
                      {e.merchant}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{e.date}</td>
                  <td className="px-4 py-2">{e.categoryName}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatMinor(e.amountMinor, e.currency)}
                  </td>
                  <td className="px-4 py-2">
                    <StatusBadge status={e.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}

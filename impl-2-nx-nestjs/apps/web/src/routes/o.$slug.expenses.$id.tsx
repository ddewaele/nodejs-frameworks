import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { formatMinor } from '@teamspend/domain-expenses';
import { useState } from 'react';
import { NotFoundPage } from '../components/not-found';
import { Loading, useMe } from '../components/session';
import { StatusBadge } from '../components/status-badge';
import { Alert, Button, Card, Label } from '../components/ui';
import { api, isStatus } from '../lib/api';
import { expenseQuery } from '../lib/queries';
import { uploadReceipt } from '../lib/receipts';

export const Route = createFileRoute('/o/$slug/expenses/$id')({
  component: ExpensePage,
});

function Field({
  label,
  testId,
  data,
  children,
}: {
  label: string;
  testId: string;
  data?: Record<`data-${string}`, string | undefined>;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-3 gap-2 border-b border-border py-2 text-sm last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="col-span-2" data-testid={testId} {...data}>
        {children}
      </dd>
    </div>
  );
}

function ExpensePage() {
  const { slug, id } = Route.useParams();
  const me = useMe();
  const queryClient = useQueryClient();
  const expense = useQuery(expenseQuery(slug, id));
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['org', slug] });
  const submit = useMutation({
    mutationFn: () =>
      api(
        `/orgs/${encodeURIComponent(slug)}/expenses/${encodeURIComponent(id)}/submit`,
        { method: 'POST' },
      ),
    onSuccess: refresh,
  });
  const attach = useMutation({
    mutationFn: (file: File) => uploadReceipt(slug, id, file),
    onSuccess: refresh,
  });
  const [picked, setPicked] = useState(0);

  if (expense.isPending) return <Loading />;
  // Missing, someone else's and another organisation's all look the same.
  if (isStatus(expense.error, 404)) return <NotFoundPage />;
  if (expense.isError) return <Alert>Could not load this expense.</Alert>;

  const e = expense.data;
  const mine = me.data?.id === e.owner.id;
  const download = `/api/orgs/${encodeURIComponent(slug)}/expenses/${encodeURIComponent(id)}/receipt`;

  return (
    <div
      className="mx-auto max-w-2xl space-y-4"
      data-testid="expense-details"
      data-expense-id={e.id}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold" data-testid="expense-merchant">
          {e.merchant}
        </h2>
        <StatusBadge status={e.status} />
      </div>
      <Card>
        <dl>
          <Field
            label="Amount"
            testId="expense-amount"
            data={{
              'data-amount-minor': String(e.amountMinor),
              'data-currency': e.currency,
            }}
          >
            {formatMinor(e.amountMinor, e.currency)}
          </Field>
          <Field label="Date" testId="expense-date">
            {e.date}
          </Field>
          <Field label="Category" testId="expense-category">
            {e.category.name}
          </Field>
          <Field
            label="Description"
            testId="expense-description"
            data={{ 'data-empty': e.description ? undefined : 'true' }}
          >
            {e.description ?? '—'}
          </Field>
          <Field label="Reference" testId="expense-reference">
            {e.reference ?? '—'}
          </Field>
          <Field label="Owner" testId="expense-owner">
            {e.owner.email}
          </Field>
          {e.decision ? (
            <Field
              label={e.status === 'rejected' ? 'Rejected by' : 'Approved by'}
              testId="expense-decision"
              data={{
                'data-by-email': e.decision.byEmail,
                'data-note': e.decision.note ?? undefined,
              }}
            >
              {e.decision.byEmail}
              {e.decision.note ? (
                <span className="block text-muted">“{e.decision.note}”</span>
              ) : null}
            </Field>
          ) : null}
        </dl>
      </Card>

      <Card data-testid="expense-receipt-card">
        <h3 className="mb-2 text-sm font-medium">Receipt</h3>
        {e.receipt ? (
          <div
            className="flex items-center gap-4"
            data-testid="expense-receipt"
            data-file-name={e.receipt.fileName}
            data-mime-type={e.receipt.mimeType}
          >
            {e.receipt.mimeType.startsWith('image/') &&
            e.receipt.mimeType !== 'image/heic' ? (
              <img
                src={download}
                alt="Receipt preview"
                className="h-20 w-20 rounded-md border border-border object-cover"
              />
            ) : null}
            <div className="text-sm">
              <div className="font-medium">{e.receipt.fileName}</div>
              <a
                href={download}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline"
                data-testid="receipt-download"
              >
                Open receipt
              </a>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted" data-testid="no-receipt">
            No receipt attached.
          </p>
        )}
        {mine && e.status === 'draft' ? (
          <div className="mt-3">
            <Label htmlFor="attach">
              {e.receipt ? 'Replace receipt' : 'Attach a receipt'}
            </Label>
            <input
              key={picked}
              id="attach"
              type="file"
              accept="image/jpeg,image/png,image/heic,.heic,application/pdf"
              onChange={(ev) => {
                const f = ev.target.files?.[0];
                if (f)
                  attach.mutate(f, {
                    onSettled: () => setPicked((n) => n + 1),
                  });
              }}
              className="block w-full text-sm"
            />
            {attach.isError ? (
              <Alert className="mt-2">{attach.error.message}</Alert>
            ) : null}
          </div>
        ) : null}
      </Card>

      {mine && e.status === 'draft' ? (
        <div>
          {submit.isError ? (
            <Alert className="mb-2">{submit.error.message}</Alert>
          ) : null}
          <Button
            onClick={() => submit.mutate()}
            disabled={submit.isPending}
            data-testid="submit-expense"
          >
            {submit.isPending ? 'Submitting…' : 'Submit for approval'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  type CreateExpenseFormValues,
  type CreateExpenseInput,
  createExpenseInput,
  type ExpenseDetails,
  MAX_RECEIPT_BYTES,
  RECEIPT_MIME_TYPES,
} from '@teamspend/shared-contracts';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Loading } from '../components/session';
import {
  Alert,
  Button,
  Card,
  FieldError,
  Input,
  Label,
  PageTitle,
  Select,
} from '../components/ui';
import { api } from '../lib/api';
import { categoriesQuery, orgQuery } from '../lib/queries';
import { mimeOf, uploadReceipt } from '../lib/receipts';

export const Route = createFileRoute('/o/$slug/expenses/new')({
  component: NewExpense,
});

const today = (): string => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in the user's timezone

/** Quick checks for a good experience; the API repeats all of them and also looks inside the file. */
function receiptProblem(file: File | undefined): string | undefined {
  if (!file) return undefined;
  if (!(RECEIPT_MIME_TYPES as readonly string[]).includes(mimeOf(file)))
    return 'Use a JPEG, PNG, HEIC or PDF file.';
  if (file.size > MAX_RECEIPT_BYTES) return 'The file is larger than 10 MB.';
  return undefined;
}

function NewExpense() {
  const { slug } = Route.useParams();
  const org = useQuery(orgQuery(slug));
  const categories = useQuery(categoriesQuery(slug));
  if (org.isPending || categories.isPending) return <Loading />;
  if (org.isError || categories.isError)
    return <Alert>Could not load the form.</Alert>;
  return (
    <Form
      slug={slug}
      currency={org.data.baseCurrency}
      categories={categories.data}
    />
  );
}

function Form({
  slug,
  currency,
  categories,
}: {
  slug: string;
  currency: string;
  categories: { id: string; name: string }[];
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | undefined>();
  const [draftWithoutReceipt, setDraftWithoutReceipt] = useState<
    string | undefined
  >();
  const form = useForm<CreateExpenseFormValues, unknown, CreateExpenseInput>({
    resolver: zodResolver(createExpenseInput),
    defaultValues: {
      amount: '',
      currency: currency as CreateExpenseFormValues['currency'],
      date: today(),
      categoryId: '',
      merchant: '',
      description: '',
    },
  });
  const fileError = receiptProblem(file);

  const save = useMutation({
    mutationFn: async (input: CreateExpenseInput) => {
      const expense = await api<ExpenseDetails>(
        `/orgs/${encodeURIComponent(slug)}/expenses`,
        { method: 'POST', body: input },
      );
      if (file) {
        try {
          await uploadReceipt(slug, expense.id, file);
        } catch (e) {
          // The expense exists as a draft; do not lose it because the file failed.
          setDraftWithoutReceipt(expense.id);
          throw e;
        }
      }
      return expense;
    },
    onSuccess: async (expense) => {
      await queryClient.invalidateQueries({
        queryKey: ['org', slug, 'expenses'],
      });
      await navigate({
        to: '/o/$slug/expenses/$id',
        params: { slug, id: expense.id },
      });
    },
  });

  return (
    <div className="mx-auto max-w-xl">
      <PageTitle sub="Saved as a draft. Submit it for approval when you are ready.">
        New expense
      </PageTitle>
      <Card>
        <form
          onSubmit={form.handleSubmit((v) => {
            if (!fileError) save.mutate(v);
          })}
          className="space-y-4"
          noValidate
          data-testid="expense-form"
        >
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Label htmlFor="amount">Amount</Label>
              <Input
                id="amount"
                inputMode="decimal"
                placeholder="23.40"
                autoComplete="off"
                {...form.register('amount')}
              />
              <FieldError message={form.formState.errors.amount?.message} />
            </div>
            <div>
              <Label htmlFor="currency">Currency</Label>
              <Input id="currency" readOnly {...form.register('currency')} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="date">Date</Label>
              <Input id="date" type="date" {...form.register('date')} />
              <FieldError message={form.formState.errors.date?.message} />
            </div>
            <div>
              <Label htmlFor="category">Category</Label>
              <Select id="category" {...form.register('categoryId')}>
                <option value="">Choose…</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <FieldError message={form.formState.errors.categoryId?.message} />
            </div>
          </div>
          <div>
            <Label htmlFor="merchant">Merchant</Label>
            <Input
              id="merchant"
              autoComplete="off"
              {...form.register('merchant')}
            />
            <FieldError message={form.formState.errors.merchant?.message} />
          </div>
          <div>
            <Label htmlFor="description">Description (optional)</Label>
            <Input
              id="description"
              autoComplete="off"
              {...form.register('description')}
            />
          </div>
          <div>
            <Label htmlFor="reference">Reference (optional)</Label>
            <Input
              id="reference"
              autoComplete="off"
              {...form.register('reference')}
            />
          </div>
          <div>
            <Label htmlFor="receipt">Receipt (optional)</Label>
            <input
              id="receipt"
              type="file"
              accept={RECEIPT_MIME_TYPES.join(',') + ',.heic'}
              onChange={(e) => setFile(e.target.files?.[0])}
              className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-surface file:px-3 file:py-1.5"
            />
            <FieldError message={fileError} />
          </div>
          {save.isError ? (
            <Alert data-testid="expense-error">
              {save.error.message}
              {draftWithoutReceipt ? (
                <>
                  {' '}
                  <Link
                    to="/o/$slug/expenses/$id"
                    params={{ slug, id: draftWithoutReceipt }}
                    className="underline"
                  >
                    Open the saved draft
                  </Link>
                </>
              ) : null}
            </Alert>
          ) : null}
          <Button
            type="submit"
            disabled={save.isPending}
            data-testid="create-expense"
          >
            {save.isPending ? 'Saving…' : 'Create expense'}
          </Button>
        </form>
      </Card>
    </div>
  );
}

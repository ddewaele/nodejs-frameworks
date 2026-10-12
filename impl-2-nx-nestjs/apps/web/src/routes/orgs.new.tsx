import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  CURRENCIES,
  type CreateOrgInput,
  createOrgInput,
  type OrgSummary,
} from '@teamspend/shared-contracts';
import { useForm } from 'react-hook-form';
import { RequireSession } from '../components/session';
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

export const Route = createFileRoute('/orgs/new')({
  component: () => <RequireSession>{() => <NewOrg />}</RequireSession>,
});

function NewOrg() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useForm<CreateOrgInput>({
    resolver: zodResolver(createOrgInput),
    defaultValues: { name: '', baseCurrency: 'EUR' },
  });
  const create = useMutation({
    mutationFn: (input: CreateOrgInput) =>
      api<OrgSummary>('/orgs', { method: 'POST', body: input }),
    onSuccess: async (org) => {
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      await navigate({ to: '/o/$slug', params: { slug: org.slug } });
    },
  });

  return (
    <div className="mx-auto max-w-md">
      <PageTitle sub="You become its owner. Default categories are added for you.">
        New organisation
      </PageTitle>
      <Card>
        <form
          onSubmit={form.handleSubmit((v) => create.mutate(v))}
          className="space-y-4"
          noValidate
          data-testid="new-org-form"
        >
          <div>
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              autoComplete="organization"
              {...form.register('name')}
            />
            <FieldError message={form.formState.errors.name?.message} />
          </div>
          <div>
            <Label htmlFor="baseCurrency">Base currency</Label>
            <Select id="baseCurrency" {...form.register('baseCurrency')}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <FieldError message={form.formState.errors.baseCurrency?.message} />
          </div>
          {create.isError ? <Alert>{create.error.message}</Alert> : null}
          <Button
            type="submit"
            disabled={create.isPending}
            data-testid="create-org"
          >
            {create.isPending ? 'Creating…' : 'Create organisation'}
          </Button>
        </form>
      </Card>
    </div>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  INVITABLE_ROLES,
  type InviteInput,
  inviteInput,
} from '@teamspend/shared-contracts';
import { useForm } from 'react-hook-form';
import { Loading } from '../components/session';
import {
  Alert,
  Button,
  Card,
  FieldError,
  Input,
  Label,
  Select,
} from '../components/ui';
import { api } from '../lib/api';
import {
  membersQuery,
  orgQuery,
  pendingInvitationsQuery,
} from '../lib/queries';

export const Route = createFileRoute('/o/$slug/settings/members')({
  component: Members,
});

function Members() {
  const { slug } = Route.useParams();
  const org = useQuery(orgQuery(slug));
  const members = useQuery(membersQuery(slug));
  const canInvite = org.data?.role === 'owner' || org.data?.role === 'admin';

  if (members.isPending) return <Loading />;
  if (members.isError) return <Alert>Could not load members.</Alert>;

  return (
    <div className="space-y-6" data-testid="members-page">
      <Card className="p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-muted">
              <th className="px-4 py-2 font-medium">Member</th>
              <th className="px-4 py-2 font-medium">Role</th>
            </tr>
          </thead>
          <tbody>
            {members.data.map((m) => (
              <tr
                key={m.userId}
                className="border-b border-border last:border-0"
                data-testid="member-row"
                data-email={m.email}
              >
                <td className="px-4 py-2">
                  <div className="font-medium">{m.displayName}</div>
                  <div className="text-muted" data-testid="member-email">
                    {m.email}
                  </div>
                </td>
                <td className="px-4 py-2 capitalize" data-testid="member-role">
                  {m.role}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {canInvite ? <InviteSection slug={slug} /> : null}
    </div>
  );
}

function InviteSection({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const pending = useQuery(pendingInvitationsQuery(slug));
  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteInput),
    defaultValues: { email: '', role: 'member' },
  });
  const invite = useMutation({
    mutationFn: (input: InviteInput) =>
      api(`/orgs/${encodeURIComponent(slug)}/invitations`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['org', slug, 'invitations'],
      });
      form.reset({ email: '', role: form.getValues('role') });
    },
  });

  return (
    <Card>
      <h2 className="mb-4 text-lg font-semibold">Invite a member</h2>
      <form
        onSubmit={form.handleSubmit((v) => invite.mutate(v))}
        className="flex flex-wrap items-start gap-3"
        noValidate
        data-testid="invite-form"
      >
        <div className="min-w-64 flex-1">
          <Label htmlFor="invite-email">Email</Label>
          <Input
            id="invite-email"
            type="email"
            autoComplete="off"
            {...form.register('email')}
          />
          <FieldError message={form.formState.errors.email?.message} />
        </div>
        <div>
          <Label htmlFor="invite-role">Role</Label>
          <Select id="invite-role" {...form.register('role')}>
            {INVITABLE_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </div>
        <Button
          type="submit"
          className="mt-6"
          disabled={invite.isPending}
          data-testid="send-invite"
        >
          {invite.isPending ? 'Sending…' : 'Send invitation'}
        </Button>
      </form>
      <div className="mt-3 space-y-2">
        {invite.isSuccess ? (
          <Alert tone="success" data-testid="invite-sent">
            Invitation sent to{' '}
            {invite.data &&
            typeof invite.data === 'object' &&
            'email' in invite.data
              ? String(invite.data.email)
              : 'the address'}
            .
          </Alert>
        ) : null}
        {invite.isError ? (
          <Alert data-testid="invite-error">{invite.error.message}</Alert>
        ) : null}
      </div>
      {pending.data && pending.data.length > 0 ? (
        <div className="mt-6" data-testid="pending-invitations">
          <h3 className="mb-2 text-sm font-medium text-muted">
            Pending invitations
          </h3>
          <ul className="space-y-1 text-sm">
            {pending.data.map((p) => (
              <li
                key={p.id}
                data-testid="pending-invitation"
                data-email={p.email}
              >
                {p.email} · <span className="capitalize">{p.role}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

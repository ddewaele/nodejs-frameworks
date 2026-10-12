import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { Loading, signInUrl, useMe } from '../components/session';
import { Alert, Button, Card, linkButton, PageTitle } from '../components/ui';
import { api } from '../lib/api';
import { invitationQuery } from '../lib/queries';

export const Route = createFileRoute('/invitations/$token')({
  component: Invitation,
});

function Invitation() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = useMe();
  const preview = useQuery(invitationQuery(token));
  const accept = useMutation({
    mutationFn: () =>
      api<{ orgSlug: string }>(
        `/invitations/${encodeURIComponent(token)}/accept`,
        { method: 'POST' },
      ),
    onSuccess: async ({ orgSlug }) => {
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      await navigate({ to: '/o/$slug', params: { slug: orgSlug } });
    },
  });

  if (preview.isPending || me.isPending) return <Loading />;

  // Unknown token (404) and used / expired / withdrawn (410) all stop here with a plain message.
  if (preview.isError) {
    return (
      <div className="mx-auto max-w-md">
        <Alert data-testid="invitation-error">
          {preview.error.message === 'Not Found'
            ? 'This invitation link is not valid.'
            : preview.error.message}
        </Alert>
      </div>
    );
  }

  const inv = preview.data;
  const wrongAccount = me.data && me.data.email !== inv.email;
  return (
    <div className="mx-auto max-w-md" data-testid="invitation">
      <PageTitle sub={`Invitation for ${inv.email}`}>
        Join {inv.orgName}
      </PageTitle>
      <Card className="space-y-4">
        <p className="text-sm">
          You have been invited to join <strong>{inv.orgName}</strong> as{' '}
          <strong className="capitalize">{inv.role}</strong>.
        </p>
        {wrongAccount ? (
          <Alert tone="warning" data-testid="wrong-account">
            You are signed in as {me.data?.email}, but this invitation was sent
            to {inv.email}.
          </Alert>
        ) : null}
        {accept.isError ? (
          <Alert data-testid="invitation-error">{accept.error.message}</Alert>
        ) : null}
        {me.data ? (
          <Button
            onClick={() => accept.mutate()}
            disabled={accept.isPending}
            data-testid="accept-invitation"
          >
            {accept.isPending ? 'Joining…' : 'Accept invitation'}
          </Button>
        ) : (
          <a
            href={signInUrl(`/invitations/${token}`)}
            className={linkButton({}, 'w-full')}
            data-testid="sign-in-to-accept"
          >
            Sign in with Google to accept
          </a>
        )}
      </Card>
    </div>
  );
}

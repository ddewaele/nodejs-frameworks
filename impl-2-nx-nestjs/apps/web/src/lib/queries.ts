import { queryOptions } from '@tanstack/react-query';
import type {
  InvitationPreview,
  MemberRow,
  OrgSummary,
} from '@teamspend/shared-contracts';
import { api, isStatus } from './api';

export interface Me {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  orgs: OrgSummary[];
}

/** `null` means signed out; any other failure is a real error. */
export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: async (): Promise<Me | null> => {
    try {
      return await api<Me>('/me');
    } catch (e) {
      if (isStatus(e, 401)) return null;
      throw e;
    }
  },
  staleTime: 30_000,
});

export const orgQuery = (slug: string) =>
  queryOptions({
    queryKey: ['org', slug],
    queryFn: () => api<OrgSummary>(`/orgs/${encodeURIComponent(slug)}`),
    retry: false,
  });

export const membersQuery = (slug: string) =>
  queryOptions({
    queryKey: ['org', slug, 'members'],
    queryFn: () =>
      api<MemberRow[]>(`/orgs/${encodeURIComponent(slug)}/members`),
  });

export interface PendingInvitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
}

export const pendingInvitationsQuery = (slug: string) =>
  queryOptions({
    queryKey: ['org', slug, 'invitations'],
    queryFn: () =>
      api<PendingInvitation[]>(`/orgs/${encodeURIComponent(slug)}/invitations`),
  });

export const invitationQuery = (token: string) =>
  queryOptions({
    queryKey: ['invitation', token],
    queryFn: () =>
      api<InvitationPreview>(`/invitations/${encodeURIComponent(token)}`),
    retry: false,
  });

# Milestone 4: Identity, members and audit

[All milestones](../04-milestones.md) · previous: [M3](m03-multi-currency.md) · next: [M5](m05-background-jobs.md)

| | |
|---|---|
| Size | M |
| Depends on | M1: Sessions, memberships and the audit writes already exist |
| Status | Not started on any stack |

## Goal

Everything about people and accountability that is not an expense: the second login provider, linking, sessions, member management, and the audit viewer.

## In scope
- FR-IAM-01 remainder: GitHub sign-in; same verified email from a second provider links to the existing user **after an explicit confirmation step** (replaces M1's silent link); sessions last 30 days with a 7-day idle timeout.
- FR-IAM-02: revoke all sessions. FR-IAM-03: profile with display name, locale and timezone (stored now, used by the UI in M11). FR-IAM-04: delete account with anonymisation to a tombstone user; a sole owner must transfer or delete the org first.
- FR-ORG-03: change roles, remove members, transfer ownership (owner only; exactly one owner at all times). FR-ORG-05: delete org after typing its name; soft delete now, the 30-day purge lands in M5.
- FR-AUD-02: audit viewer with filters by actor, entity, action, date. FR-AUD-03: CSV export for a date range (bounded size here; large exports are M8).
- Section 7.8: user data export as JSON.
- Section 7.1: CSRF protection on every state-changing browser request; security headers (CSP without `unsafe-inline` scripts, HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy) with an automated check.
- S10 (profile, sessions), S11 (members), S14 (audit log).

## Out of scope

Notification preferences (M7), language switching (M11).

## New shared assets

OIDC mock user with the same email on both providers (the dataset already has the identities for it); shared specs for linking, session revocation and the audit viewer (golden path 8).

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Linking confirmation:** the route and test ids of the confirmation step, and what the user sees when the second provider's email is unverified.
- **Session lifetime tests** use a clock control (the mock IdP cannot age a session), so every stack needs a documented way to shift time in tests.
- **Tombstone user:** display name `Deleted user`, no email, keeps their expenses and audit events.
- **Audit viewer:** filter parameter names in the URL; CSV export columns equal the audit event fields of spec §5.1.
- **Page-object additions:** `signOutEverywhere()`, `Profile.update()`, `OrgScope.changeRole()`, `removeMember()`, `transferOwnership()`, `auditLog(filters)`.

## Done means

Golden path 8 passes. A CSRF test shows a cross-site POST fails. Removing a member keeps their expenses. Deleting an account leaves org history readable. The security-header check runs in `pnpm verify`.

## Numbers to record

Lines of hand-written auth code versus library; number of security-relevant decisions left to the developer (scoring dimension 1); effort to enforce the single-owner invariant.

## Where the stacks will differ

Managed IdPs (Auth0, Clerk, Cognito, stack 4) versus library auth (Better Auth) on linking, revocation and tombstone users.

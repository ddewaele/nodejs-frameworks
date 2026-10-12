import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@teamspend/infra-prisma';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Browser,
  bootApp,
  startOidcMock,
  waitForMail,
} from '../testing/harness';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  /* DATABASE_URL may come from the environment */
}

const unique = (prefix: string) =>
  `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

// Real Nest app + Postgres + OIDC mock + Mailpit (`pnpm infra:up && pnpm seed`).
describe.runIf(process.env.DATABASE_URL)(
  'organisations, tenancy and invitations',
  () => {
    let mock: Awaited<ReturnType<typeof startOidcMock>>;
    let app: INestApplication;
    let api: string;
    const prisma = createPrismaClient();

    beforeAll(async () => {
      mock = await startOidcMock();
      ({ app, url: api } = await bootApp(`${mock.url}/google`));
    });
    afterAll(async () => {
      await app?.close();
      await prisma.$disconnect();
      mock?.stop();
    });

    async function signedInAs(user: string): Promise<Browser> {
      const b = new Browser(api);
      await b.signIn(mock.url, user);
      return b;
    }

    describe('create organisation', () => {
      it('makes the creator owner, seeds 6 categories and writes the audit trail', async () => {
        const nia = await signedInAs('user:newcomer');
        const name = unique('Hooli');
        const created = await nia.call('POST', '/api/orgs', {
          name,
          baseCurrency: 'EUR',
        });
        expect(created.status).toBe(201);
        expect(created.body).toMatchObject({
          role: 'owner',
          baseCurrency: 'EUR',
          name,
        });
        expect(created.body.slug).toMatch(/^hooli-[0-9a-f]{8}$/);

        const members = await nia.call(
          'GET',
          `/api/orgs/${created.body.slug}/members`,
        );
        expect(members.body).toEqual([
          expect.objectContaining({
            email: 'newcomer@example.test',
            role: 'owner',
          }),
        ]);

        const me = await nia.call('GET', '/api/me');
        expect(me.body.orgs.map((o: { slug: string }) => o.slug)).toContain(
          created.body.slug,
        );

        const categories = await prisma.category.findMany({
          where: { orgId: created.body.id },
        });
        expect(categories.map((c) => c.name).sort()).toEqual([
          'Accommodation',
          'Meals',
          'Office',
          'Other',
          'Software',
          'Travel',
        ]);
        const audit = await prisma.auditEvent.findMany({
          where: { orgId: created.body.id },
        });
        expect(audit.map((a) => a.action).sort()).toEqual([
          'category.created',
          'category.created',
          'category.created',
          'category.created',
          'category.created',
          'category.created',
          'membership.added',
          'org.created',
        ]);
        expect(audit.every((a) => a.actorId === me.body.id)).toBe(true);
      });

      it('gives a second organisation with the same name the next free slug', async () => {
        const nia = await signedInAs('user:newcomer');
        const name = unique('Pied Piper');
        const first = await nia.call('POST', '/api/orgs', {
          name,
          baseCurrency: 'USD',
        });
        const second = await nia.call('POST', '/api/orgs', {
          name,
          baseCurrency: 'USD',
        });
        expect(second.body.slug).toBe(`${first.body.slug}-2`);
      });

      it('rejects an invalid body with a field-level error', async () => {
        const nia = await signedInAs('user:newcomer');
        const bad = await nia.call('POST', '/api/orgs', {
          name: 'x',
          baseCurrency: 'XXX',
        });
        expect(bad.status).toBe(400);
        expect(bad.body.code).toBe('validation_failed');
        expect(
          bad.body.details.map((d: { path: string }) => d.path).sort(),
        ).toEqual(['baseCurrency', 'name']);
      });
    });

    describe('tenant isolation (API layer)', () => {
      it('shows an organisation only to its members, and "not found" looks the same as "no access"', async () => {
        const alice = await signedInAs('user:alice'); // owner of acme only
        const own = await alice.call('GET', '/api/orgs/acme/members');
        expect(own.status).toBe(200);
        const emails = own.body.map((m: { email: string }) => m.email);
        expect(emails).toContain('alice@example.test');
        expect(emails).not.toContain('frank@example.test'); // owner of globex

        const foreign = await alice.call('GET', '/api/orgs/globex/members');
        const missing = await alice.call(
          'GET',
          '/api/orgs/no-such-org/members',
        );
        expect(foreign.status).toBe(404);
        expect(missing.status).toBe(404);
        expect(foreign.body).toEqual(missing.body);

        expect((await alice.call('GET', '/api/orgs/globex')).status).toBe(404);
        expect(
          (
            await alice.call('POST', '/api/orgs/globex/invitations', {
              email: 'x@y.co',
              role: 'member',
            })
          ).status,
        ).toBe(404);
      });

      it('requires a session for every org route', async () => {
        const anon = new Browser(api);
        expect((await anon.call('GET', '/api/orgs/acme/members')).status).toBe(
          401,
        );
        expect(
          (
            await anon.call('POST', '/api/orgs', {
              name: 'Nope',
              baseCurrency: 'EUR',
            })
          ).status,
        ).toBe(401);
      });
    });

    describe('roles', () => {
      it('only admins and owners may invite', async () => {
        const body = {
          email: `x-${crypto.randomUUID().slice(0, 6)}@example.test`,
          role: 'member',
        };
        expect(
          (
            await (
              await signedInAs('user:carol')
            ).call('POST', '/api/orgs/acme/invitations', body)
          ).status,
        ).toBe(403); // member
        expect(
          (
            await (
              await signedInAs('user:bob')
            ).call('POST', '/api/orgs/acme/invitations', body)
          ).status,
        ).toBe(403); // approver
        expect(
          (
            await (
              await signedInAs('user:ken')
            ).call('POST', '/api/orgs/acme/invitations', body)
          ).status,
        ).toBe(201); // admin
      });

      it('refuses to invite an owner', async () => {
        const alice = await signedInAs('user:alice');
        const res = await alice.call('POST', '/api/orgs/acme/invitations', {
          email: 'o@example.test',
          role: 'owner',
        });
        expect(res.status).toBe(400);
      });

      it('does not re-invite an existing member', async () => {
        const alice = await signedInAs('user:alice');
        const res = await alice.call('POST', '/api/orgs/acme/invitations', {
          email: 'carol@example.test',
          role: 'member',
        });
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('already_member');
      });
    });

    describe('invitations', () => {
      async function freshOrg() {
        const nia = await signedInAs('user:newcomer');
        const name = unique('Initrode');
        const org = (
          await nia.call('POST', '/api/orgs', { name, baseCurrency: 'EUR' })
        ).body;
        return { nia, org: org as { id: string; slug: string; name: string } };
      }
      const tokenOf = (link: string) =>
        link.split('/invitations/')[1] as string;

      it('emails exactly one link; accepting adds the member once and audits it', async () => {
        const { nia, org } = await freshOrg();
        const sent = await nia.call(
          'POST',
          `/api/orgs/${org.slug}/invitations`,
          { email: 'erin@example.test', role: 'approver' },
        );
        expect(sent.status).toBe(201);

        const mail = await waitForMail('erin@example.test', org.name);
        expect(mail.links).toHaveLength(1);
        expect(mail.links[0]).toMatch(/\/invitations\/[A-Za-z0-9_-]{40,}$/);
        const token = tokenOf(mail.links[0] as string);

        const stored = await prisma.invitation.findFirstOrThrow({
          where: { orgId: org.id, email: 'erin@example.test' },
        });
        expect(stored.tokenHash).not.toBe(token); // only the hash is stored
        expect(stored.tokenHash).toHaveLength(64);

        // The public preview works for anyone with the link.
        const anon = new Browser(api);
        expect(
          (await anon.call('GET', `/api/invitations/${token}`)).body,
        ).toEqual({
          orgName: org.name,
          email: 'erin@example.test',
          role: 'approver',
        });
        expect(
          (await anon.call('POST', `/api/invitations/${token}/accept`)).status,
        ).toBe(401);

        // Somebody else cannot use a forwarded link.
        const yara = await signedInAs('user:yara');
        const stolen = await yara.call(
          'POST',
          `/api/invitations/${token}/accept`,
        );
        expect(stolen.status).toBe(403);
        expect(stolen.body.code).toBe('email_mismatch');

        const erin = await signedInAs('user:erin');
        expect(
          (await erin.call('POST', `/api/invitations/${token}/accept`)).body,
        ).toEqual({ orgSlug: org.slug });
        expect(
          (await erin.call('GET', `/api/orgs/${org.slug}`)).body.role,
        ).toBe('approver');

        // Single use.
        const again = await erin.call(
          'POST',
          `/api/invitations/${token}/accept`,
        );
        expect(again.status).toBe(410);
        expect(again.body.code).toBe('used');

        const members = (await nia.call('GET', `/api/orgs/${org.slug}/members`))
          .body;
        expect(
          members.map(
            (m: { email: string; role: string }) => `${m.email}:${m.role}`,
          ),
        ).toEqual([
          'erin@example.test:approver',
          'newcomer@example.test:owner',
        ]);
        const actions = (
          await prisma.auditEvent.findMany({ where: { orgId: org.id } })
        ).map((a) => a.action);
        expect(actions).toEqual(
          expect.arrayContaining(['invitation.created', 'invitation.accepted']),
        );
        expect(actions.filter((a) => a === 'membership.added')).toHaveLength(2);
      });

      it('a newer invitation to the same address revokes the older link', async () => {
        const { nia, org } = await freshOrg();
        const invite = () =>
          nia.call('POST', `/api/orgs/${org.slug}/invitations`, {
            email: 'yara@example.test',
            role: 'member',
          });
        await invite();
        const first = tokenOf(
          (await waitForMail('yara@example.test', org.name)).links[0] as string,
        );
        await invite();
        // Mailpit now holds two mails with this subject; the newest is listed first.
        await new Promise((r) => setTimeout(r, 300));
        const stored = await prisma.invitation.findMany({
          where: { orgId: org.id },
          orderBy: { createdAt: 'asc' },
        });
        expect(stored.map((i) => i.status)).toEqual(['revoked', 'pending']);

        const yara = await signedInAs('user:yara');
        const old = await yara.call('POST', `/api/invitations/${first}/accept`);
        expect(old.status).toBe(410);
        expect(old.body.code).toBe('revoked');
      });

      it('refuses an expired invitation', async () => {
        const { nia, org } = await freshOrg();
        await nia.call('POST', `/api/orgs/${org.slug}/invitations`, {
          email: 'erin@example.test',
          role: 'member',
        });
        const token = tokenOf(
          (await waitForMail('erin@example.test', org.name)).links[0] as string,
        );
        await prisma.invitation.updateMany({
          where: { orgId: org.id },
          data: { expiresAt: new Date(Date.now() - 1000) },
        });

        const anon = new Browser(api);
        const res = await anon.call('GET', `/api/invitations/${token}`);
        expect(res.status).toBe(410);
        expect(res.body.code).toBe('expired');
      });

      it('treats an unknown token as not found', async () => {
        expect(
          (await new Browser(api).call('GET', '/api/invitations/nope')).status,
        ).toBe(404);
      });
    });
  },
);

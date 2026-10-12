import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@teamspend/infra-prisma';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Browser, bootApp, startOidcMock } from '../testing/harness';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  /* DATABASE_URL may come from the environment */
}

const SAMPLES = new URL(
  '../../../../../shared-fixtures/dataset/data/receipts/',
  import.meta.url,
).pathname;
const sample = (name: string) => readFileSync(join(SAMPLES, name));
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

// Real Nest app + Postgres + S3 emulator + OIDC mock (`pnpm infra:up && pnpm seed`).
describe.runIf(process.env.DATABASE_URL)(
  'expenses, receipts and approvals',
  () => {
    let mock: Awaited<ReturnType<typeof startOidcMock>>;
    let app: INestApplication;
    let api: string;
    const prisma = createPrismaClient();
    const sessions = new Map<string, Browser>();

    beforeAll(async () => {
      mock = await startOidcMock();
      ({ app, url: api } = await bootApp(`${mock.url}/google`));
    });
    afterAll(async () => {
      await app?.close();
      await prisma.$disconnect();
      mock?.stop();
    });

    /** One signed-in browser per persona for the whole file. */
    async function as(user: string): Promise<Browser> {
      let b = sessions.get(user);
      if (!b) {
        b = new Browser(api);
        await b.signIn(mock.url, user);
        sessions.set(user, b);
      }
      return b;
    }

    async function categoryId(
      b: Browser,
      slug: string,
      name: string,
    ): Promise<string> {
      const list = (await b.call('GET', `/api/orgs/${slug}/categories`))
        .body as { id: string; name: string }[];
      const found = list.find((c) => c.name === name);
      if (!found) throw new Error(`no category ${name} in ${slug}`);
      return found.id;
    }

    async function draft(
      b: Browser,
      overrides: Record<string, unknown> = {},
      slug = 'acme',
    ) {
      const res = await b.call('POST', `/api/orgs/${slug}/expenses`, {
        amount: '23.40',
        currency: 'EUR',
        date: '2026-10-15',
        categoryId: await categoryId(b, slug, 'Meals'),
        merchant: `API Bistro ${crypto.randomUUID().slice(0, 6)}`,
        description: 'Client lunch',
        reference: 'PO-1042',
        ...overrides,
      });
      return res;
    }

    /** Browser-style upload: PUT the bytes to the signed URL with exactly the signed headers. */
    async function upload(
      b: Browser,
      expenseId: string,
      file: Uint8Array,
      claim: { fileName: string; mimeType: string },
    ) {
      const ticket = await b.call(
        'POST',
        `/api/orgs/acme/expenses/${expenseId}/receipt-upload`,
        { ...claim, sizeBytes: file.length },
      );
      if (ticket.status !== 201) return { ticket };
      const put = await fetch(ticket.body.url, {
        method: 'PUT',
        headers: ticket.body.headers,
        body: file,
      });
      return { ticket, put };
    }

    describe('create', () => {
      it('stores integer minor units and audits the creation', async () => {
        const carol = await as('user:carol');
        const res = await draft(carol);
        expect(res.status).toBe(201);
        expect(res.body).toMatchObject({
          status: 'draft',
          amountMinor: 2340,
          currency: 'EUR',
          date: '2026-10-15',
          category: { name: 'Meals' },
          description: 'Client lunch',
          reference: 'PO-1042',
          owner: { email: 'carol@example.test' },
          receipt: null,
          decision: null,
        });
        const got = await carol.call(
          'GET',
          `/api/orgs/acme/expenses/${res.body.id}`,
        );
        expect(got.body).toEqual(res.body);

        const row = await prisma.expense.findUniqueOrThrow({
          where: { id: res.body.id },
        });
        expect(row).toMatchObject({
          amountMinor: 2340,
          amountBaseMinor: 2340,
          source: 'manual',
          status: 'draft',
        });
        const events = await prisma.auditEvent.findMany({
          where: { entityId: res.body.id },
        });
        expect(events.map((e) => e.action)).toEqual(['expense.created']);
        expect(events[0]?.actorId).toBe(res.body.owner.id);

        const mine = await carol.call('GET', '/api/orgs/acme/expenses');
        expect(
          mine.body.some((e: { id: string }) => e.id === res.body.id),
        ).toBe(true);
      });

      it("rejects bad input with field errors, and other orgs' categories", async () => {
        const carol = await as('user:carol');
        const bad = await draft(carol, { amount: '23,40', merchant: '' });
        expect(bad.status).toBe(400);
        expect(
          [
            ...new Set(bad.body.details.map((d: { path: string }) => d.path)),
          ].sort(),
        ).toEqual(['amount', 'merchant']);

        expect((await draft(carol, { amount: '0.00' })).status).toBe(400);
        expect((await draft(carol, { date: '2026-02-30' })).status).toBe(400);

        const foreign = await prisma.category.findFirstOrThrow({
          where: { org: { slug: 'globex' }, isArchived: false },
        });
        const res = await draft(carol, { categoryId: foreign.id });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('invalid_category');

        const archived = await prisma.category.findFirstOrThrow({
          where: { org: { slug: 'acme' }, isArchived: true },
        });
        expect(
          (await draft(carol, { categoryId: archived.id })).body.code,
        ).toBe('invalid_category');
      });

      it("supports only the organisation's base currency for now", async () => {
        const res = await draft(await as('user:carol'), { currency: 'USD' });
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('currency_not_supported');
      });
    });

    describe('receipts', () => {
      it('uploads straight to storage, is verified server-side, and downloads byte for byte', async () => {
        const carol = await as('user:carol');
        const file = sample('sample-01.jpg');
        const { body: expense } = await draft(carol);

        const { ticket, put } = await upload(carol, expense.id, file, {
          fileName: 'sample-01.jpg',
          mimeType: 'image/jpeg',
        });
        expect(ticket.status).toBe(201);
        expect(new URL(ticket.body.url).host).not.toBe(new URL(api).host); // not through the API
        expect(put?.status).toBe(200);

        const done = await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/receipt-upload/complete`,
        );
        expect(done.status).toBe(200);
        expect(done.body.receipt).toMatchObject({
          fileName: 'sample-01.jpg',
          mimeType: 'image/jpeg',
          status: 'done',
          sizeBytes: file.length,
        });

        const row = await prisma.receipt.findUniqueOrThrow({
          where: { expenseId: expense.id },
        });
        expect(row.storageKey).toMatch(
          /^receipts\/[0-9a-f-]{36}\/[0-9a-f-]{36}\//,
        );

        const redirect = await carol.request(
          `/api/orgs/acme/expenses/${expense.id}/receipt`,
        );
        expect(redirect.status).toBe(302);
        const bytes = new Uint8Array(
          await (
            await fetch(redirect.headers.get('location') ?? '')
          ).arrayBuffer(),
        );
        expect(sha(bytes)).toBe(sha(file));

        const actions = (
          await prisma.auditEvent.findMany({ where: { entityId: expense.id } })
        ).map((e) => e.action);
        expect(actions).toContain('expense.receipt_attached');
      });

      it('accepts a PDF', async () => {
        const carol = await as('user:carol');
        const { body: expense } = await draft(carol);
        const { put } = await upload(
          carol,
          expense.id,
          sample('sample-31.pdf'),
          { fileName: 'sample-31.pdf', mimeType: 'application/pdf' },
        );
        expect(put?.status).toBe(200);
        const done = await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/receipt-upload/complete`,
        );
        expect(done.body.receipt).toMatchObject({
          mimeType: 'application/pdf',
          status: 'done',
        });
      });

      it('refuses unsupported types and oversized files before issuing a URL', async () => {
        const carol = await as('user:carol');
        const { body: expense } = await draft(carol);
        const gif = await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/receipt-upload`,
          { fileName: 'a.gif', mimeType: 'image/gif', sizeBytes: 10 },
        );
        expect(gif.status).toBe(400); // not in the allowed enum
        const huge = await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/receipt-upload`,
          {
            fileName: 'a.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 10 * 1024 * 1024 + 1,
          },
        );
        expect(huge.status).toBe(400);
      });

      it('detects a file that is not what it claims to be, and removes it', async () => {
        const carol = await as('user:carol');
        const { body: expense } = await draft(carol);
        const html = new TextEncoder().encode(
          '<html><script>alert(1)</script></html>',
        );
        const { put } = await upload(carol, expense.id, html, {
          fileName: 'receipt.jpg',
          mimeType: 'image/jpeg',
        });
        expect(put?.status).toBe(200); // storage cannot tell; the API can

        const done = await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/receipt-upload/complete`,
        );
        expect(done.status).toBe(422);
        expect(done.body.code).toBe('receipt_rejected');
        expect(
          (await carol.call('GET', `/api/orgs/acme/expenses/${expense.id}`))
            .body.receipt,
        ).toBeNull();
      });

      it('cannot complete an upload that never happened', async () => {
        const carol = await as('user:carol');
        const { body: expense } = await draft(carol);
        const ticket = await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/receipt-upload`,
          {
            fileName: 'x.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 1000,
          },
        );
        expect(ticket.status).toBe(201); // a URL was issued, but nothing was PUT to it
        const done = await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/receipt-upload/complete`,
        );
        expect(done.status).toBe(409);
        expect(done.body.code).toBe('upload_missing');
      });

      it('only the owner of a draft can attach a receipt', async () => {
        const { body: expense } = await draft(await as('user:carol'));
        const dave = await as('user:dave'); // another member
        const res = await dave.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/receipt-upload`,
          { fileName: 'x.jpg', mimeType: 'image/jpeg', sizeBytes: 10 },
        );
        expect(res.status).toBe(404); // cannot even see it
      });
    });

    describe('submit and approve', () => {
      it('walks draft -> submitted -> approved with a full audit trail', async () => {
        const carol = await as('user:carol');
        const bob = await as('user:bob'); // approver
        const { body: expense } = await draft(carol, {
          amount: '120.00',
          merchant: `API Rail ${crypto.randomUUID().slice(0, 6)}`,
        });

        const submitted = await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/submit`,
        );
        expect(submitted.status).toBe(200);
        expect(submitted.body.status).toBe('submitted');
        expect(submitted.body.submittedAt).toBeTruthy();
        expect(
          (
            await carol.call(
              'POST',
              `/api/orgs/acme/expenses/${expense.id}/submit`,
            )
          ).status,
        ).toBe(409); // not a draft any more

        const queue = await bob.call(
          'GET',
          `/api/orgs/acme/approvals?expense=${expense.id}`,
        );
        expect(queue.body.items.map((i: { id: string }) => i.id)).toEqual([
          expense.id,
        ]);

        const approved = await bob.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/approve`,
          {},
        );
        expect(approved.status).toBe(200);
        expect(approved.body.status).toBe('approved');
        expect(approved.body.decision).toMatchObject({
          byEmail: 'bob@example.test',
        });
        expect(
          (
            await bob.call(
              'GET',
              `/api/orgs/acme/approvals?expense=${expense.id}`,
            )
          ).body.items,
        ).toEqual([]);
        expect(
          (
            await bob.call(
              'POST',
              `/api/orgs/acme/expenses/${expense.id}/approve`,
              {},
            )
          ).status,
        ).toBe(409);

        const trail = await prisma.auditEvent.findMany({
          where: { entityId: expense.id },
          orderBy: { createdAt: 'asc' },
        });
        expect(trail.map((e) => e.action)).toEqual([
          'expense.created',
          'expense.submitted',
          'expense.approved',
        ]);
        expect(trail[2]).toMatchObject({
          before: { status: 'submitted' },
          after: { status: 'approved', decisionNote: null },
        });
      });

      it('rejecting needs a note, and records it', async () => {
        const carol = await as('user:carol');
        const bob = await as('user:bob');
        const { body: expense } = await draft(carol);
        await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/submit`,
        );

        expect(
          (
            await bob.call(
              'POST',
              `/api/orgs/acme/expenses/${expense.id}/reject`,
              {},
            )
          ).status,
        ).toBe(400);
        const rejected = await bob.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/reject`,
          { note: 'Receipt unreadable' },
        );
        expect(rejected.body).toMatchObject({
          status: 'rejected',
          decision: { byEmail: 'bob@example.test', note: 'Receipt unreadable' },
        });
      });

      it('nobody approves their own expense, whatever their role', async () => {
        const bob = await as('user:bob');
        const { body: expense } = await draft(bob);
        await bob.call('POST', `/api/orgs/acme/expenses/${expense.id}/submit`);

        const own = await bob.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/approve`,
          {},
        );
        expect(own.status).toBe(403);
        expect(own.body.code).toBe('self_approval');
        // visible in the queue, but not decidable by the owner
        expect(
          (
            await bob.call(
              'GET',
              `/api/orgs/acme/approvals?expense=${expense.id}`,
            )
          ).body.items,
        ).toHaveLength(1);
        // the owner of the org can
        expect(
          (
            await (
              await as('user:alice')
            ).call('POST', `/api/orgs/acme/expenses/${expense.id}/approve`, {})
          ).status,
        ).toBe(200);
      });

      it('members get no approval queue and cannot decide; drafts cannot be decided', async () => {
        const carol = await as('user:carol');
        const { body: expense } = await draft(carol);
        expect(
          (await carol.call('GET', '/api/orgs/acme/approvals')).status,
        ).toBe(403);
        expect(
          (
            await carol.call(
              'POST',
              `/api/orgs/acme/expenses/${expense.id}/approve`,
              {},
            )
          ).status,
        ).toBe(403);
        expect(
          (
            await (
              await as('user:bob')
            ).call('POST', `/api/orgs/acme/expenses/${expense.id}/approve`, {})
          ).status,
        ).toBe(404); // a draft is private to its owner
      });

      it('two approvers racing: exactly one decision lands', async () => {
        const carol = await as('user:carol');
        const { body: expense } = await draft(carol);
        await carol.call(
          'POST',
          `/api/orgs/acme/expenses/${expense.id}/submit`,
        );
        const [a, b] = await Promise.all([
          (await as('user:bob')).call(
            'POST',
            `/api/orgs/acme/expenses/${expense.id}/approve`,
            {},
          ),
          (await as('user:laura')).call(
            'POST',
            `/api/orgs/acme/expenses/${expense.id}/approve`,
            {},
          ),
        ]);
        expect([a.status, b.status].sort()).toEqual([200, 409]);
        const decided = (
          await prisma.auditEvent.findMany({ where: { entityId: expense.id } })
        ).filter((e) => e.action === 'expense.approved');
        expect(decided).toHaveLength(1);
      });
    });

    describe('tenant isolation (API layer, expenses)', () => {
      it("cannot read, change, approve or download another org's expense, by id", async () => {
        const foreign = await prisma.expense.findFirstOrThrow({
          where: { org: { slug: 'globex' }, status: 'submitted' },
          include: { receipt: true },
        });
        const carol = await as('user:carol'); // acme member only
        const bob = await as('user:bob'); // acme approver only
        const probes = [
          ['GET', `/api/orgs/globex/expenses/${foreign.id}`],
          ['GET', `/api/orgs/acme/expenses/${foreign.id}`],
          ['POST', `/api/orgs/acme/expenses/${foreign.id}/submit`],
          ['GET', `/api/orgs/acme/expenses/${foreign.id}/receipt`],
          ['GET', `/api/orgs/globex/approvals?expense=${foreign.id}`],
          ['POST', `/api/orgs/globex/expenses/${foreign.id}/approve`, {}],
        ] as const;
        for (const user of [carol, bob]) {
          for (const [method, path, body] of probes) {
            const res = await user.call(method, path, body);
            expect([path, res.status]).toEqual([path, 404]);
          }
        }
        // A plain member pressing approve in their own org is refused by role (403) before any id is
        // looked at: the same answer for an id that exists and one that does not.
        const approveInOwnOrg = `/api/orgs/acme/expenses/${foreign.id}/approve`;
        expect((await carol.call('POST', approveInOwnOrg, {})).status).toBe(
          403,
        );
        expect((await bob.call('POST', approveInOwnOrg, {})).status).toBe(404);
        expect(
          (
            await prisma.expense.findUniqueOrThrow({
              where: { id: foreign.id },
            })
          ).status,
        ).toBe('submitted');
      });

      it('a multi-org user gets the expense only through its own org', async () => {
        const foreign = await prisma.expense.findFirstOrThrow({
          where: { org: { slug: 'globex' }, status: 'approved' },
        });
        const dave = await as('user:dave'); // member of all three, admin in globex
        expect(
          (await dave.call('GET', `/api/orgs/globex/expenses/${foreign.id}`))
            .status,
        ).toBe(200);
        expect(
          (await dave.call('GET', `/api/orgs/acme/expenses/${foreign.id}`))
            .status,
        ).toBe(404);
        expect(
          (await dave.call('GET', `/api/orgs/initech/expenses/${foreign.id}`))
            .status,
        ).toBe(404);
      });

      it("members only see their own expenses; approvers see submitted ones, not others' drafts", async () => {
        const othersDraft = await prisma.expense
          .findFirstOrThrow({
            where: {
              org: { slug: 'acme' },
              status: 'draft',
              owner: undefined as never,
            },
          })
          .catch(() => null);
        void othersDraft;
        const carolId = (await (await as('user:carol')).call('GET', '/api/me'))
          .body.id as string;
        const draftOfSomeoneElse = await prisma.expense.findFirstOrThrow({
          where: {
            org: { slug: 'acme' },
            status: 'draft',
            ownerUserId: { not: carolId },
          },
        });
        const submittedOfSomeoneElse = await prisma.expense.findFirstOrThrow({
          where: {
            org: { slug: 'acme' },
            status: 'approved',
            ownerUserId: { not: carolId },
          },
        });
        const carol = await as('user:carol');
        expect(
          (
            await carol.call(
              'GET',
              `/api/orgs/acme/expenses/${submittedOfSomeoneElse.id}`,
            )
          ).status,
        ).toBe(404);
        const bob = await as('user:bob');
        expect(
          (
            await bob.call(
              'GET',
              `/api/orgs/acme/expenses/${submittedOfSomeoneElse.id}`,
            )
          ).status,
        ).toBe(200);
        const bobId = (await bob.call('GET', '/api/me')).body.id as string;
        if (draftOfSomeoneElse.ownerUserId !== bobId) {
          expect(
            (
              await bob.call(
                'GET',
                `/api/orgs/acme/expenses/${draftOfSomeoneElse.id}`,
              )
            ).status,
          ).toBe(404);
        }
        const all = (
          await bob.call('GET', '/api/orgs/acme/expenses?scope=all&limit=100')
        ).body as { status: string; ownerEmail: string }[];
        expect(
          all.every(
            (e) => e.status !== 'draft' || e.ownerEmail === 'bob@example.test',
          ),
        ).toBe(true);
      });

      it('malformed ids are plain 404s, not errors', async () => {
        const carol = await as('user:carol');
        expect(
          (await carol.call('GET', '/api/orgs/acme/expenses/not-a-uuid'))
            .status,
        ).toBe(404);
        expect(
          (
            await carol.call(
              'GET',
              `/api/orgs/acme/expenses/${crypto.randomUUID()}`,
            )
          ).status,
        ).toBe(404);
      });
    });
  },
);

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, forOrg, TenantScopeError } from './index.ts';

// Integration test against the seeded local database (`pnpm infra:up && pnpm db:deploy && pnpm seed`).
try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  /* .env is optional; DATABASE_URL may come from the environment */
}

describe.runIf(process.env.DATABASE_URL)(
  'forOrg tenant scope (real database)',
  () => {
    const prisma = createPrismaClient();
    let acme: string;
    let globex: string;
    let globexExpense: string;

    beforeAll(async () => {
      acme = (
        await prisma.organisation.findUniqueOrThrow({ where: { slug: 'acme' } })
      ).id;
      globex = (
        await prisma.organisation.findUniqueOrThrow({
          where: { slug: 'globex' },
        })
      ).id;
      globexExpense = (
        await prisma.expense.findFirstOrThrow({ where: { orgId: globex } })
      ).id;
    });
    afterAll(() => prisma.$disconnect());

    it('lists only the scoped org', async () => {
      const rows = await forOrg(prisma, acme).expense.findMany({ take: 200 });
      expect(rows.length).toBeGreaterThan(0);
      expect(new Set(rows.map((r) => r.orgId))).toEqual(new Set([acme]));
    });

    it('cannot read another org by id', async () => {
      expect(
        await forOrg(prisma, acme).expense.findUnique({
          where: { id: globexExpense },
        }),
      ).toBeNull();
      expect(await forOrg(prisma, acme).expense.count()).not.toBe(
        await prisma.expense.count(),
      );
    });

    it('cannot update or delete another org', async () => {
      const scoped = forOrg(prisma, acme);
      await expect(
        scoped.expense.update({
          where: { id: globexExpense },
          data: { merchant: 'x' },
        }),
      ).rejects.toThrow();
      expect(
        (
          await scoped.expense.updateMany({
            where: { id: globexExpense },
            data: { merchant: 'x' },
          })
        ).count,
      ).toBe(0);
      expect(
        (await scoped.expense.deleteMany({ where: { id: globexExpense } }))
          .count,
      ).toBe(0);
      expect(
        (
          await prisma.expense.findUniqueOrThrow({
            where: { id: globexExpense },
          })
        ).merchant,
      ).not.toBe('x');
    });

    it('refuses to write into another org and fails closed on unscoped operations', async () => {
      const scoped = forOrg(prisma, acme);
      await expect(
        scoped.category.create({
          data: {
            id: crypto.randomUUID(),
            orgId: globex,
            name: 'x',
            colour: '#000',
          },
        }),
      ).rejects.toBeInstanceOf(TenantScopeError);
      await expect(
        scoped.category.upsert({
          where: { id: crypto.randomUUID() },
          create: {} as never,
          update: {},
        }),
      ).rejects.toBeInstanceOf(TenantScopeError);
      await expect(scoped.user.findMany()).rejects.toBeInstanceOf(
        TenantScopeError,
      );
    });

    it('scopes receipts through their expense', async () => {
      const foreign = await prisma.receipt.findFirstOrThrow({
        where: { expense: { orgId: globex } },
      });
      expect(
        await forOrg(prisma, acme).receipt.findUnique({
          where: { id: foreign.id },
        }),
      ).toBeNull();
      expect(
        await forOrg(prisma, globex).receipt.findUnique({
          where: { id: foreign.id },
        }),
      ).not.toBeNull();
    });
  },
);

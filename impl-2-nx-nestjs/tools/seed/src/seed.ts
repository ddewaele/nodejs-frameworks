/**
 * Loads the committed dataset (shared-fixtures/dataset) into Postgres, replacing whatever is there.
 * Milestone 1 tables only; the rest of the dataset is skipped until its tables exist.
 * Never generates data: every row comes from the JSON files.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, readManifest, readTable } from '@teamspend/dataset';
import { createPrismaClient } from '@teamspend/infra-prisma';
import { createStorage } from '@teamspend/infra-storage';

const prisma = createPrismaClient();
const date = (iso: string | null) => (iso === null ? null : new Date(iso));

/** Postgres allows 65 535 bind parameters per statement; stay well under it. */
async function insertAll<T extends object>(
  label: string,
  rows: readonly T[],
  write: (batch: T[]) => Promise<unknown>,
): Promise<void> {
  const columns = Object.keys(rows[0] ?? {}).length || 1;
  const size = Math.max(1, Math.floor(30_000 / columns));
  const t0 = performance.now();
  for (let i = 0; i < rows.length; i += size)
    await write(rows.slice(i, i + size));
  console.log(
    `  ${label.padEnd(14)} ${String(rows.length).padStart(6)} rows  ${Math.round(performance.now() - t0)} ms`,
  );
}

async function main(): Promise<void> {
  const started = performance.now();
  console.log('Seeding from shared-fixtures/dataset ...');

  await prisma.$executeRawUnsafe(
    'TRUNCATE audit_events, receipts, expenses, categories, invitations, memberships, identities, organisations, users CASCADE',
  );

  const users = readTable('users');
  await insertAll('users', users, (data) =>
    prisma.user.createMany({
      data: data.map((u) => ({
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        locale: u.locale,
        timezone: u.timezone,
        createdAt: new Date(u.createdAt),
      })),
    }),
  );
  const identities = users.flatMap((u) =>
    u.identities.map((i) => ({ ...i, userId: u.id })),
  );
  await insertAll('identities', identities, (data) =>
    prisma.identity.createMany({ data }),
  );

  await insertAll('organisations', readTable('organisations'), (data) =>
    prisma.organisation.createMany({
      data: data.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        baseCurrency: o.baseCurrency,
        createdAt: new Date(o.createdAt),
        deletedAt: date(o.deletedAt),
      })),
    }),
  );
  await insertAll('memberships', readTable('memberships'), (data) =>
    prisma.membership.createMany({
      data: data.map((m) => ({ ...m, joinedAt: new Date(m.joinedAt) })),
    }),
  );
  await insertAll('invitations', readTable('invitations'), (data) =>
    prisma.invitation.createMany({
      data: data.map(({ key: _key, ...i }) => ({
        ...i,
        createdAt: new Date(i.createdAt),
        expiresAt: new Date(i.expiresAt),
        acceptedAt: date(i.acceptedAt),
      })),
    }),
  );
  await insertAll('categories', readTable('categories'), (data) =>
    prisma.category.createMany({ data: data.map(({ key: _key, ...c }) => c) }),
  );
  await insertAll('expenses', readTable('expenses'), (data) =>
    prisma.expense.createMany({
      data: data.map(({ key: _key, ...e }) => ({
        ...e,
        expenseDate: new Date(`${e.expenseDate}T00:00:00Z`),
        submittedAt: date(e.submittedAt),
        decidedAt: date(e.decidedAt),
        reimbursedAt: date(e.reimbursedAt),
        createdAt: new Date(e.createdAt),
        updatedAt: new Date(e.updatedAt),
        deletedAt: date(e.deletedAt),
      })),
    }),
  );
  await insertAll('receipts', readTable('receipts'), (data) =>
    // `fileKey` points at the sample file; `uploadReceiptFiles` below puts it in object storage.
    prisma.receipt.createMany({
      data: data.map(({ fileKey: _fileKey, ...r }) => ({
        ...r,
        uploadedAt: new Date(r.uploadedAt),
      })),
    }),
  );
  await uploadReceiptFiles(readTable('receipts'));
  await insertAll('audit_events', readTable('audit-events'), (data) =>
    prisma.auditEvent.createMany({
      data: data.map((a) => ({
        ...a,
        before: a.before ?? undefined,
        after: a.after ?? undefined,
        createdAt: new Date(a.createdAt),
      })),
    }),
  );

  await verify();
  console.log(`Done in ${Math.round(performance.now() - started)} ms`);
}

/** Every receipt row gets its file at `storageKey`, copied from the 40 sample files. */
async function uploadReceiptFiles(
  receipts: readonly {
    storageKey: string;
    fileKey: string;
    mimeType: string;
  }[],
): Promise<void> {
  const t0 = performance.now();
  const storage = createStorage();
  await storage.ensureBucket();
  const samples = new Map<string, Uint8Array>();
  const queue = [...receipts];
  const worker = async (): Promise<void> => {
    for (let r = queue.pop(); r; r = queue.pop()) {
      let bytes = samples.get(r.fileKey);
      if (!bytes) {
        bytes = readFileSync(join(DATA_DIR, r.fileKey));
        samples.set(r.fileKey, bytes);
      }
      await storage.put(r.storageKey, bytes, r.mimeType);
    }
  };
  await Promise.all(Array.from({ length: 24 }, worker));
  console.log(
    `  receipt files  ${String(receipts.length).padStart(6)} objects ${Math.round(performance.now() - t0)} ms`,
  );
}

/** Same counts as the dataset manifest, and the same money and status totals per org. */
async function verify(): Promise<void> {
  const manifest = readManifest();
  const counts: Record<string, number> = {
    users: await prisma.user.count(),
    organisations: await prisma.organisation.count(),
    memberships: await prisma.membership.count(),
    invitations: await prisma.invitation.count(),
    categories: await prisma.category.count(),
    expenses: await prisma.expense.count(),
    receipts: await prisma.receipt.count(),
    'audit-events': await prisma.auditEvent.count(),
  };
  const problems = Object.entries(counts)
    .filter(([table, n]) => manifest.counts[table] !== n)
    .map(
      ([table, n]) =>
        `${table}: expected ${manifest.counts[table]}, found ${n}`,
    );

  const expected = new Map<
    string,
    { sum: number; byStatus: Record<string, number> }
  >();
  for (const e of readTable('expenses')) {
    const o = expected.get(e.orgId) ?? { sum: 0, byStatus: {} };
    o.sum += e.amountBaseMinor;
    o.byStatus[e.status] = (o.byStatus[e.status] ?? 0) + 1;
    expected.set(e.orgId, o);
  }
  for (const [orgId, want] of expected) {
    const sum = await prisma.expense.aggregate({
      where: { orgId },
      _sum: { amountBaseMinor: true },
    });
    if (sum._sum.amountBaseMinor !== want.sum)
      problems.push(
        `org ${orgId}: base amount sum ${sum._sum.amountBaseMinor} != ${want.sum}`,
      );
    const grouped = await prisma.expense.groupBy({
      by: ['status'],
      where: { orgId },
      _count: true,
    });
    for (const g of grouped) {
      if (want.byStatus[g.status] !== g._count)
        problems.push(
          `org ${orgId}: ${g.status} ${g._count} != ${want.byStatus[g.status]}`,
        );
    }
  }
  if (problems.length > 0)
    throw new Error(`Seed verification failed:\n  ${problems.join('\n  ')}`);
  console.log(
    '  verified counts and per-org totals against manifest.json:',
    counts,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

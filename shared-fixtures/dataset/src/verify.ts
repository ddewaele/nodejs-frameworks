import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Currency, convertMinor, formatRate, parseRate, rateMicro } from "./fx.ts";
import { sha256 } from "./ids.ts";
import {
  DATA_DIR,
  listSamples,
  type Manifest,
  readDataset,
  readManifest,
  renderDataset,
} from "./io.ts";
import { day, NOW, WINDOW_START } from "./time.ts";
import type { Dataset, Role } from "./types.ts";
import { median } from "./util.ts";

const ROLE_RANK: Record<Role, number> = { member: 0, approver: 1, admin: 2, owner: 3 };

export const EXPECTED_COUNTS: Record<string, number> = {
  users: 25,
  organisations: 3,
  memberships: 29,
  invitations: 6,
  categories: 30,
  budgets: 324,
  expenses: 15_000,
  receipts: 4_500,
  reports: 45,
  "import-jobs": 9,
  integrations: 12,
  "api-keys": 6,
  notifications: 300,
};

class Problems {
  readonly list: string[] = [];
  check(ok: boolean, message: string): void {
    if (!ok && this.list.length < 200) this.list.push(message);
  }
}

/** Checksums of the files on disk against manifest.json. */
export function verifyChecksums(dir: string = DATA_DIR): string[] {
  const p = new Problems();
  const manifest = readManifest(dir);
  for (const [path, expected] of Object.entries(manifest.checksums)) {
    let actual = "<missing>";
    try {
      actual = sha256(readFileSync(join(dir, path)));
    } catch {}
    p.check(actual === expected, `checksum mismatch: ${path}`);
  }
  const onDisk = listSamples(join(dir, "receipts")).map((s) => s.fileKey);
  for (const key of onDisk)
    p.check(key in manifest.checksums, `receipt sample not in manifest: ${key}`);
  return p.list;
}

/** Referential integrity and spec invariants (§5.2) plus the distribution rules (§1.4). */
export function verifyDataset(
  d: Dataset,
  sampleKeys: ReadonlySet<string>,
  manifest?: Manifest,
): string[] {
  const p = new Problems();
  const unique = (name: string, values: readonly string[]) =>
    p.check(new Set(values).size === values.length, `${name}: duplicate ids`);

  for (const [file, expected] of Object.entries(EXPECTED_COUNTS)) {
    const actual = (d as unknown as Record<string, unknown[]>)[file]?.length;
    p.check(actual === expected, `${file}: expected ${expected} rows, found ${actual}`);
    if (manifest)
      p.check(
        manifest.counts[file] === actual,
        `${file}: manifest count ${manifest.counts[file]} != ${actual}`,
      );
  }
  p.check(
    d["audit-events"].length > 30_000,
    `audit-events: unexpectedly few (${d["audit-events"].length})`,
  );

  for (const name of [
    "users",
    "organisations",
    "invitations",
    "categories",
    "budgets",
    "expenses",
    "receipts",
    "reports",
    "import-jobs",
    "integrations",
    "api-keys",
    "notifications",
    "audit-events",
  ] as const) {
    unique(
      name,
      d[name].map((r) => r.id),
    );
  }

  const users = new Map(d.users.map((u) => [u.id, u]));
  const orgs = new Map(d.organisations.map((o) => [o.id, o]));
  p.check(new Set(d.users.map((u) => u.email)).size === d.users.length, "users: duplicate emails");
  p.check(
    new Set(d.organisations.map((o) => o.slug)).size === d.organisations.length,
    "organisations: duplicate slugs",
  );

  // memberships
  const role = new Map<string, Role>();
  const joined = new Map<string, number>();
  for (const m of d.memberships) {
    p.check(
      users.has(m.userId) && orgs.has(m.orgId),
      `membership references unknown user/org: ${m.userId}/${m.orgId}`,
    );
    const k = `${m.userId}|${m.orgId}`;
    p.check(!role.has(k), `membership not unique: ${k}`);
    role.set(k, m.role);
    joined.set(k, Date.parse(m.joinedAt));
  }
  for (const o of d.organisations) {
    const owners = d.memberships.filter((m) => m.orgId === o.id && m.role === "owner").length;
    p.check(owners === 1, `${o.slug}: expected exactly one owner, found ${owners}`);
  }

  // personas
  const roleOf = (u: string, o: string) =>
    role.get(
      `${d.users.find((x) => x.key === `user:${u}`)?.id}|${d.organisations.find((x) => x.key === `org:${o}`)?.id}`,
    );
  p.check(roleOf("alice", "acme") === "owner", "persona: alice must own acme");
  p.check(roleOf("bob", "acme") === "approver", "persona: bob must be approver in acme");
  p.check(roleOf("carol", "acme") === "member", "persona: carol must be member in acme");
  p.check(
    roleOf("dave", "acme") === "member" &&
      roleOf("dave", "globex") === "admin" &&
      roleOf("dave", "initech") === "owner",
    "persona: dave roles",
  );
  const erin = d.users.find((u) => u.key === "user:erin");
  p.check(
    !!erin && !d.memberships.some((m) => m.userId === erin.id),
    "persona: erin must have no memberships",
  );

  // invitations
  const byStatus = (s: string) => d.invitations.filter((i) => i.status === s).length;
  p.check(
    byStatus("pending") === 2 &&
      byStatus("expired") === 2 &&
      byStatus("accepted") === 1 &&
      byStatus("revoked") === 1,
    "invitations: status mix must be 2 pending, 2 expired, 1 accepted, 1 revoked",
  );
  const secrets = new Map(d["invitations.secrets"].map((s) => [s.id, s.token]));
  for (const i of d.invitations) {
    p.check(
      orgs.has(i.orgId) && users.has(i.invitedByUserId),
      `invitation ${i.key}: dangling reference`,
    );
    p.check(
      sha256(secrets.get(i.id) ?? "") === i.tokenHash,
      `invitation ${i.key}: token hash does not match secret`,
    );
  }

  // categories & budgets
  const cats = new Map(d.categories.map((c) => [c.id, c]));
  for (const o of d.organisations) {
    const mine = d.categories.filter((c) => c.orgId === o.id);
    p.check(
      mine.length === 10 &&
        mine.filter((c) => c.isDefault).length === 6 &&
        mine.filter((c) => c.isArchived).length === 1,
      `${o.slug}: categories must be 6 default + 4 custom with 1 archived`,
    );
    p.check(
      new Set(mine.map((c) => c.name)).size === mine.length,
      `${o.slug}: duplicate category names`,
    );
  }
  const budgetKeys = new Set<string>();
  for (const b of d.budgets) {
    const c = cats.get(b.categoryId);
    p.check(
      !!c && c.orgId === b.orgId && !c.isArchived,
      `budget ${b.id}: bad or archived category`,
    );
    p.check(
      Number.isSafeInteger(b.amountMinor) && b.amountMinor > 0,
      `budget ${b.id}: amountMinor must be a positive integer`,
    );
    const k = `${b.categoryId}|${b.month}`;
    p.check(!budgetKeys.has(k), `budget not unique per category+month: ${k}`);
    budgetKeys.add(k);
  }

  // import jobs
  const jobs = new Map(d["import-jobs"].map((j) => [j.id, j]));
  const createdPerJob = new Map<string, number>();
  for (const e of d.expenses)
    if (e.importJobId)
      createdPerJob.set(e.importJobId, (createdPerJob.get(e.importJobId) ?? 0) + 1);
  for (const j of d["import-jobs"]) {
    p.check(
      orgs.has(j.orgId) && role.has(`${j.requestedByUserId}|${j.orgId}`),
      `job ${j.key}: requester is not a member`,
    );
    if (j.status === "failed") {
      // Failed in the validation phase: rows were validated, none were processed.
      p.check(
        j.processedRows === 0 && j.createdRows === 0 && j.skippedRows === 0,
        `job ${j.key}: failed job must not have processed rows`,
      );
    } else {
      p.check(
        j.createdRows + j.skippedRows + j.errorRows === j.processedRows,
        `job ${j.key}: created+skipped+errors != processed`,
      );
      p.check(
        j.processedRows <= j.totalRows &&
          (j.status === "cancelled") === j.processedRows < j.totalRows,
        `job ${j.key}: processed/total inconsistent with status`,
      );
    }
    p.check(
      (createdPerJob.get(j.id) ?? 0) === j.createdRows,
      `job ${j.key}: createdRows ${j.createdRows} != linked expenses ${createdPerJob.get(j.id) ?? 0}`,
    );
    p.check(j.rowErrors.length === Math.min(j.errorRows, 100), `job ${j.key}: rowErrors length`);
    if (j.status === "failed")
      p.check(
        j.errorRows / j.totalRows > 0.05 && j.createdRows === 0,
        `job ${j.key}: failed job must exceed 5 % invalid and create nothing`,
      );
    else
      p.check(j.errorRows / j.totalRows <= 0.05, `job ${j.key}: non-failed job above 5 % invalid`);
  }
  for (const org of d.organisations) {
    const s = d["import-jobs"]
      .filter((j) => j.orgId === org.id)
      .map((j) => j.status)
      .sort()
      .join(",");
    p.check(
      s === "cancelled,completed,failed",
      `${org.slug}: import jobs must be completed, failed, cancelled`,
    );
  }

  // expenses
  const expenses = new Map(d.expenses.map((e) => [e.id, e]));
  const reports = new Map(d.reports.map((r) => [r.id, r]));
  const refs = new Set<string>();
  const nowDay = day(NOW);
  const windowStartDay = day(WINDOW_START);
  for (const e of d.expenses) {
    const org = orgs.get(e.orgId);
    const where = e.key;
    if (!org) {
      p.check(false, `${where}: unknown org`);
      continue;
    }
    const ownerRole = role.get(`${e.ownerUserId}|${e.orgId}`);
    p.check(ownerRole !== undefined, `${where}: owner is not a member of the org`);
    const cat = cats.get(e.categoryId);
    p.check(cat?.orgId === e.orgId, `${where}: category belongs to another org`);
    if (e.reportId) {
      const r = reports.get(e.reportId);
      p.check(
        r?.orgId === e.orgId && r.ownerUserId === e.ownerUserId,
        `${where}: report org/owner mismatch`,
      );
    }
    // money
    p.check(
      Number.isSafeInteger(e.amountMinor) && e.amountMinor > 0,
      `${where}: amountMinor must be a positive integer`,
    );
    p.check(
      Number.isSafeInteger(e.amountBaseMinor) && e.amountBaseMinor > 0,
      `${where}: amountBaseMinor must be a positive integer`,
    );
    const micro = rateMicro(e.expenseDate, e.currency as Currency, org.baseCurrency);
    p.check(
      e.fxRate === formatRate(micro) && parseRate(e.fxRate) === micro,
      `${where}: fxRate ${e.fxRate} != frozen rate`,
    );
    p.check(
      e.amountBaseMinor ===
        convertMinor(e.amountMinor, micro, e.currency as Currency, org.baseCurrency),
      `${where}: amountBaseMinor does not match amountMinor x fxRate`,
    );
    p.check(e.amountBaseMinor < 1_000_000, `${where}: base amount not below 10 000.00`);
    // dates
    p.check(
      e.expenseDate >= windowStartDay && e.expenseDate <= nowDay,
      `${where}: expenseDate outside window`,
    );
    const t = (s: string | null) => (s === null ? null : Date.parse(s));
    const chain = [t(e.createdAt), t(e.submittedAt), t(e.decidedAt), t(e.reimbursedAt)].filter(
      (x): x is number => x !== null,
    );
    p.check(
      chain.every((x, i) => i === 0 || x >= (chain[i - 1] as number)),
      `${where}: timestamps out of order`,
    );
    p.check(
      chain.every((x) => x <= NOW),
      `${where}: timestamp after the fixed now`,
    );
    p.check(
      day(Date.parse(e.createdAt)) >= e.expenseDate,
      `${where}: created before its expense date`,
    );
    p.check(
      e.updatedAt === e.createdAt || Date.parse(e.updatedAt) >= Date.parse(e.createdAt),
      `${where}: updatedAt before createdAt`,
    );
    // lifecycle
    const submitted = e.status !== "draft";
    const decided = e.status === "approved" || e.status === "rejected" || e.status === "reimbursed";
    p.check(
      (e.submittedAt !== null) === submitted,
      `${where}: submittedAt inconsistent with status ${e.status}`,
    );
    p.check(
      (e.decidedAt !== null) === decided && (e.decidedByUserId !== null) === decided,
      `${where}: decision fields inconsistent with status ${e.status}`,
    );
    p.check(
      (e.reimbursedAt !== null) === (e.status === "reimbursed"),
      `${where}: reimbursedAt inconsistent with status`,
    );
    p.check(e.status !== "rejected" || !!e.decisionNote, `${where}: rejection without note`);
    if (e.decidedByUserId) {
      p.check(e.decidedByUserId !== e.ownerUserId, `${where}: approver approved own expense`);
      p.check(
        ROLE_RANK[role.get(`${e.decidedByUserId}|${e.orgId}`) ?? "member"] >= ROLE_RANK.approver,
        `${where}: decided by someone below approver`,
      );
    }
    // source / idempotency
    p.check(
      (e.source === "import") === (e.importJobId !== null),
      `${where}: source import <-> importJobId mismatch`,
    );
    if (e.importJobId)
      p.check(jobs.get(e.importJobId)?.orgId === e.orgId, `${where}: import job in another org`);
    if (e.source !== "manual")
      p.check(e.externalRef !== null, `${where}: ${e.source} expense without externalRef`);
    if (e.externalRef) {
      const k = `${e.orgId}|${e.externalRef}`;
      p.check(!refs.has(k), `${where}: externalRef not unique per org`);
      refs.add(k);
    }
    p.check(e.deletedAt === null, `${where}: dataset must not contain soft-deleted expenses`);
  }

  // distribution rules per org
  for (const o of d.organisations) {
    const mine = d.expenses.filter((e) => e.orgId === o.id);
    const n = mine.length;
    const count = (f: (e: (typeof mine)[number]) => boolean) => mine.filter(f).length;
    p.check(n === 5000, `${o.slug}: expected 5000 expenses, found ${n}`);
    const st = (s: string) => count((e) => e.status === s);
    p.check(
      st("draft") === 750 &&
        st("submitted") === 500 &&
        st("approved") === 2750 &&
        st("rejected") === 500 &&
        st("reimbursed") === 500,
      `${o.slug}: status mix must be 15/10/55/10/10 %`,
    );
    p.check(
      count((e) => e.currency === o.baseCurrency) === 4000,
      `${o.slug}: 80 % must be in the base currency`,
    );
    p.check(
      count((e) => e.currency === "JPY") > 0 || o.baseCurrency === "JPY",
      `${o.slug}: no JPY expenses`,
    );
    p.check(
      count((e) => e.externalRef !== null) === 1250,
      `${o.slug}: 25 % must carry an externalRef`,
    );
    p.check(
      d.receipts.filter((r) => expenses.get(r.expenseId)?.orgId === o.id).length === 1500,
      `${o.slug}: 30 % must have a receipt`,
    );
    const base = mine.map((e) => e.amountBaseMinor);
    const med = median(base) / 100;
    p.check(med > 38 && med < 46, `${o.slug}: median amount ${med} not near 42.00`);
    const over1k = base.filter((x) => x > 100_000).length / n;
    p.check(
      over1k > 0.01 && over1k < 0.035,
      `${o.slug}: share above 1 000.00 is ${(over1k * 100).toFixed(2)} %, expected about 2 %`,
    );
    p.check(
      mine.filter((e) => e.expenseDate >= "2026-10-01").length > 100,
      `${o.slug}: dashboard month (2026-10) needs data`,
    );
    p.check(
      mine.some((e) => e.reportId !== null),
      `${o.slug}: no expenses in reports`,
    );
  }

  // receipts
  for (const r of d.receipts) {
    p.check(expenses.has(r.expenseId), `receipt ${r.id}: unknown expense`);
    p.check(sampleKeys.has(r.fileKey), `receipt ${r.id}: sample file ${r.fileKey} missing`);
    p.check(
      Number.isSafeInteger(r.sizeBytes) && r.sizeBytes > 0 && r.sizeBytes <= 10 * 1024 * 1024,
      `receipt ${r.id}: bad size`,
    );
  }
  p.check(
    new Set(d.receipts.map((r) => r.expenseId)).size === d.receipts.length,
    "receipts: more than one receipt per expense",
  );
  p.check(sampleKeys.size === 40, `receipts/: expected 40 sample files, found ${sampleKeys.size}`);

  // reports, integrations, keys, notifications
  for (const r of d.reports)
    p.check(role.has(`${r.ownerUserId}|${r.orgId}`), `report ${r.key}: owner not a member`);
  for (const o of d.organisations) {
    const types = d.integrations
      .filter((i) => i.orgId === o.id)
      .map((i) => i.type)
      .sort()
      .join(",");
    p.check(
      types === "google_sheets,slack,webhook,webhook",
      `${o.slug}: integrations must be sheets, slack, 2 webhooks`,
    );
    p.check(
      d.integrations.filter((i) => i.orgId === o.id && i.status === "error").length === 1,
      `${o.slug}: exactly one failing integration`,
    );
  }
  const keySecrets = new Map(d["api-keys.secrets"].map((s) => [s.id, s.plaintext]));
  for (const k of d["api-keys"]) {
    const plain = keySecrets.get(k.id) ?? "";
    p.check(
      sha256(plain) === k.keyHash && plain.startsWith(k.prefix),
      `api key ${k.key}: hash/prefix does not match secret`,
    );
  }
  for (const n of d.notifications) {
    p.check(role.has(`${n.userId}|${n.orgId}`), `notification ${n.id}: recipient not a member`);
  }
  p.check(
    d.notifications.some((n) => n.readAt === null) &&
      d.notifications.some((n) => n.readAt !== null),
    "notifications: need a mix of read and unread",
  );

  // audit consistency with expense histories
  const perExpense = new Map<string, string[]>();
  let appendOnlyOk = true;
  for (const a of d["audit-events"]) {
    if (a.entityType === "expense")
      perExpense.set(a.entityId, [...(perExpense.get(a.entityId) ?? []), a.action]);
    appendOnlyOk &&= Date.parse(a.createdAt) <= NOW && orgs.has(a.orgId);
  }
  p.check(appendOnlyOk, "audit: event after fixed now or unknown org");
  for (const e of d.expenses) {
    const actions = perExpense.get(e.id) ?? [];
    const expected = [
      "expense.created",
      ...(e.submittedAt ? ["expense.submitted"] : []),
      ...(e.decidedAt ? [e.status === "rejected" ? "expense.rejected" : "expense.approved"] : []),
      ...(e.reimbursedAt ? ["expense.reimbursed"] : []),
    ];
    p.check(
      actions.join() === expected.join(),
      `audit: history of ${e.key} is ${actions.join(">")}, expected ${expected.join(">")}`,
    );
  }
  return p.list;
}

/** Everything `pnpm dataset:verify` does. Returns a list of problems; empty means healthy. */
export function verifyAll(dir: string = DATA_DIR): {
  problems: string[];
  counts: Record<string, number>;
} {
  const problems = verifyChecksums(dir);
  const manifest = readManifest(dir);
  const dataset = readDataset(dir);
  const samples = new Set(listSamples(join(dir, "receipts")).map((s) => s.fileKey));
  problems.push(...verifyDataset(dataset, samples, manifest));
  return { problems, counts: manifest.counts };
}

export { renderDataset };

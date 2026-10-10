import { id, sha256 } from "./ids.ts";
import { ORGS, ROSTER } from "./people.ts";
import { Rng } from "./prng.ts";
import { DAY, HOUR, iso, MINUTE, NOW } from "./time.ts";
import type {
  ApiKey,
  ApiKeySecret,
  Expense,
  ImportJob,
  Integration,
  Notification,
} from "./types.ts";
import { at, must, pad } from "./util.ts";

/** Default ports of the mock servers (see mocks/README.md). */
export const MOCK_PORTS = {
  oidc: 4400,
  webhook: 4401,
  sheets: 4402,
  slack: 4403,
  fx: 4404,
} as const;

const adminOf = (slug: string): string =>
  id(`user:${must(ROSTER[slug]?.find(([, r]) => r === "owner" || r === "admin"))[0]}`);

export function buildIntegrations(seed: number): Integration[] {
  const out: Integration[] = [];
  for (const org of ORGS) {
    const rng = Rng.forStream(seed, `integrations:${org.slug}`);
    const orgId = id(`org:${org.slug}`);
    const createdBy = adminOf(org.slug);
    const hook = (name: string) =>
      `http://localhost:${MOCK_PORTS.webhook}/hook/${org.slug}-${name}`;
    const base = { orgId, createdByUserId: createdBy };
    const t0 = Date.parse("2025-09-10T09:00:00Z");
    const spec: Omit<Integration, "id" | "orgId" | "createdByUserId">[] = [
      {
        key: `integration:${org.slug}:sheets`,
        type: "google_sheets",
        name: "Expense ledger",
        config: {
          baseUrl: `http://localhost:${MOCK_PORTS.sheets}`,
          spreadsheetId: `sheet-${org.slug}-ledger`,
          sheetName: "Expenses",
          secrets: { refreshToken: `mock-refresh-${org.slug}-${rng.hex(16)}` },
        },
        status: "active",
        lastSyncAt: iso(NOW - 12 * MINUTE),
        lastError: null,
        createdAt: iso(t0),
      },
      {
        key: `integration:${org.slug}:slack`,
        type: "slack",
        name: `#${org.slug}-expenses`,
        config: {
          baseUrl: `http://localhost:${MOCK_PORTS.slack}`,
          channelId: `C${org.slug.toUpperCase().slice(0, 3)}EXP01`,
          secrets: { botToken: `xoxb-mock-${org.slug}-${rng.hex(20)}` },
        },
        status: "active",
        lastSyncAt: iso(NOW - 3 * HOUR),
        lastError: null,
        createdAt: iso(t0 + DAY),
      },
      {
        key: `integration:${org.slug}:webhook-healthy`,
        type: "webhook",
        name: "Accounting hook",
        config: {
          url: hook("healthy"),
          events: ["expense.approved", "expense.reimbursed"],
          secrets: { signingSecret: `whsec_${rng.hex(32)}` },
        },
        status: "active",
        lastSyncAt: iso(NOW - 40 * MINUTE),
        lastError: null,
        createdAt: iso(t0 + 2 * DAY),
      },
      {
        key: `integration:${org.slug}:webhook-failing`,
        type: "webhook",
        name: "Legacy ERP hook",
        config: {
          url: hook("failing"),
          events: ["expense.submitted", "expense.approved", "expense.rejected", "import.completed"],
          secrets: { signingSecret: `whsec_${rng.hex(32)}` },
        },
        status: "error",
        lastSyncAt: iso(NOW - 9 * DAY),
        lastError: "HTTP 503 from endpoint after 8 attempts",
        createdAt: iso(t0 + 3 * DAY),
      },
    ];
    for (const s of spec) out.push({ ...s, id: id(s.key), ...base });
  }
  return out;
}

export function buildApiKeys(seed: number): { keys: ApiKey[]; secrets: ApiKeySecret[] } {
  const keys: ApiKey[] = [];
  const secrets: ApiKeySecret[] = [];
  for (const org of ORGS) {
    const rng = Rng.forStream(seed, `apikeys:${org.slug}`);
    for (const kind of ["full", "readonly"] as const) {
      const key = `apikey:${org.slug}:${kind}`;
      const plaintext = `tsk_${rng.hex(36)}`;
      secrets.push({ id: id(key), key, orgKey: `org:${org.slug}`, plaintext });
      keys.push({
        id: id(key),
        key,
        orgId: id(`org:${org.slug}`),
        name: kind === "full" ? "ERP integration" : "Reporting dashboard",
        keyHash: sha256(plaintext),
        prefix: plaintext.slice(0, 8),
        scopes:
          kind === "full"
            ? ["expenses:read", "expenses:write", "reports:read"]
            : ["expenses:read", "reports:read"],
        createdByUserId: adminOf(org.slug),
        createdAt: iso(Date.parse("2025-10-01T10:00:00Z")),
        lastUsedAt: iso(NOW - (kind === "full" ? 20 : 200) * MINUTE),
        expiresAt: kind === "readonly" ? "2027-01-01T00:00:00.000Z" : null,
        revokedAt: null,
      });
    }
  }
  return { keys, secrets };
}

export function buildNotifications(
  seed: number,
  expenses: readonly Expense[],
  jobs: readonly ImportJob[],
): Notification[] {
  const out: Notification[] = [];
  for (const org of ORGS) {
    const rng = Rng.forStream(seed, `notifications:${org.slug}`);
    const orgId = id(`org:${org.slug}`);
    const roster = must(ROSTER[org.slug]);
    const approvers = roster.filter(([, r]) => r !== "member").map(([k]) => id(`user:${k}`));
    const admins = roster
      .filter(([, r]) => r === "owner" || r === "admin")
      .map(([k]) => id(`user:${k}`));
    const recent = expenses.filter(
      (e) =>
        e.orgId === orgId &&
        e.status !== "draft" &&
        e.source !== "import" &&
        Date.parse(e.createdAt) > NOW - 120 * DAY,
    );
    const pool = rng.shuffle(recent).slice(0, 90);
    const make = (
      n: number,
      userId: string,
      type: string,
      payload: Record<string, unknown>,
      createdAt: number,
    ) => {
      const read = rng.chance(0.55);
      out.push({
        id: id(`notification:${org.slug}:${pad(n, 3)}`),
        userId,
        orgId,
        type,
        payload,
        readAt: read ? iso(Math.min(NOW, createdAt + rng.int(1, 2000) * MINUTE)) : null,
        createdAt: iso(createdAt),
      });
    };
    let n = 0;
    for (const e of pool) {
      const payload = {
        expenseId: e.id,
        amountMinor: e.amountMinor,
        currency: e.currency,
        merchant: e.merchant,
      };
      if (e.status === "submitted") {
        const to = rng.pick(approvers.filter((a) => a !== e.ownerUserId));
        make(++n, to, "expense.submitted", payload, Date.parse(must(e.submittedAt)));
      } else {
        const type = e.status === "rejected" ? "expense.rejected" : "expense.approved";
        make(++n, e.ownerUserId, type, payload, Date.parse(must(e.decidedAt)));
      }
    }
    for (let k = 0; k < 7; k++) {
      make(
        ++n,
        at(admins, k % admins.length),
        "budget.over",
        { month: "2026-09", categoryId: id(`category:${org.slug}:travel`) },
        Date.parse("2026-10-02T02:00:00Z") + k * MINUTE,
      );
    }
    for (const j of jobs.filter((job) => job.orgId === orgId && job.status === "completed")) {
      make(
        ++n,
        j.requestedByUserId,
        "import.completed",
        { importJobId: j.id, created: j.createdRows },
        Date.parse(j.finishedAt),
      );
    }
    for (const j of jobs
      .filter((job) => job.orgId === orgId && job.status !== "completed")
      .slice(0, 2)) {
      make(
        ++n,
        j.requestedByUserId,
        j.status === "failed" ? "import.failed" : "import.cancelled",
        { importJobId: j.id },
        Date.parse(j.finishedAt),
      );
    }
  }
  return out;
}

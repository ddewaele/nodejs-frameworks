import type { Ledger } from "./expenses.ts";
import { id, sha256 } from "./ids.ts";
import { ORGS } from "./people.ts";
import { Rng } from "./prng.ts";
import type { AuditEvent, Budget, Category, Dataset } from "./types.ts";
import { at, must, pad } from "./util.ts";

const IPS = ["81.164.12.", "91.176.44.", "62.235.8.", "185.12.77.", "2.20.140."];
const AGENTS = ["Safari/17 macOS", "Chrome/126 Windows", "Safari/17 iOS"];

type Draft = Omit<AuditEvent, "id" | "ip" | "userAgent"> & { sort: string };

/**
 * Audit events are derived from the finished records, so the log is consistent with the expense
 * histories by construction: one event per state the record went through, at the recorded time.
 */
export function buildAudit(
  seed: number,
  d: Omit<Dataset, "audit-events">,
  ledger: Ledger,
): AuditEvent[] {
  const drafts: Draft[] = [];
  const emit = (
    orgId: string,
    createdAt: string,
    actor: { type: AuditEvent["actorType"]; id: string | null },
    action: string,
    entityType: string,
    entityId: string,
    before: AuditEvent["before"],
    after: AuditEvent["after"],
  ): void => {
    drafts.push({
      orgId,
      createdAt,
      actorType: actor.type,
      actorId: actor.id,
      action,
      entityType,
      entityId,
      before,
      after,
      sort: `${createdAt}|${entityId}|${action}`,
    });
  };
  const user = (userId: string) => ({ type: "user" as const, id: userId });
  const system = { type: "system" as const, id: null };

  for (const org of d.organisations) {
    const owner = must(d.memberships.find((m) => m.orgId === org.id && m.role === "owner"));
    emit(org.id, org.createdAt, user(owner.userId), "org.created", "organisation", org.id, null, {
      name: org.name,
      baseCurrency: org.baseCurrency,
    });
  }
  for (const m of d.memberships) {
    const org = must(d.organisations.find((o) => o.id === m.orgId));
    const inviter = must(
      d.memberships.find((x) => x.orgId === m.orgId && x.role === "owner"),
    ).userId;
    emit(
      m.orgId,
      m.joinedAt,
      m.role === "owner" ? system : user(inviter),
      "membership.added",
      "membership",
      id(`membership:${org.slug}:${m.userId}`),
      null,
      { userId: m.userId, role: m.role },
    );
  }
  for (const inv of d.invitations) {
    emit(
      inv.orgId,
      inv.createdAt,
      user(inv.invitedByUserId),
      "invitation.created",
      "invitation",
      inv.id,
      null,
      { email: inv.email, role: inv.role },
    );
    if (inv.status === "accepted")
      emit(
        inv.orgId,
        must(inv.acceptedAt),
        system,
        "invitation.accepted",
        "invitation",
        inv.id,
        { status: "pending" },
        { status: "accepted" },
      );
    if (inv.status === "revoked")
      emit(
        inv.orgId,
        new Date(Date.parse(inv.createdAt) + 86_400_000).toISOString(),
        user(inv.invitedByUserId),
        "invitation.revoked",
        "invitation",
        inv.id,
        { status: "pending" },
        { status: "revoked" },
      );
    if (inv.status === "expired")
      emit(
        inv.orgId,
        inv.expiresAt,
        system,
        "invitation.expired",
        "invitation",
        inv.id,
        { status: "pending" },
        { status: "expired" },
      );
  }
  const orgCreated = new Map(d.organisations.map((o) => [o.id, o.createdAt]));
  const ownerOf = (orgId: string) =>
    must(d.memberships.find((m) => m.orgId === orgId && m.role === "owner")).userId;
  const plus = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();
  d.categories.forEach((c: Category, i: number) => {
    emit(
      c.orgId,
      plus(must(orgCreated.get(c.orgId)), 60_000 + i * 1000),
      user(ownerOf(c.orgId)),
      "category.created",
      "category",
      c.id,
      null,
      { name: c.name, colour: c.colour },
    );
    if (c.isArchived)
      emit(
        c.orgId,
        plus(must(orgCreated.get(c.orgId)), 120 * 86_400_000),
        user(ownerOf(c.orgId)),
        "category.archived",
        "category",
        c.id,
        { isArchived: false },
        { isArchived: true },
      );
  });
  d.budgets.forEach((b: Budget, i: number) => {
    emit(
      b.orgId,
      plus("2025-10-25T09:00:00.000Z", i * 1000),
      user(ownerOf(b.orgId)),
      "budget.set",
      "budget",
      b.id,
      null,
      { categoryId: b.categoryId, month: b.month, amountMinor: b.amountMinor },
    );
  });
  for (const x of d.integrations) {
    emit(
      x.orgId,
      x.createdAt,
      user(x.createdByUserId),
      "integration.created",
      "integration",
      x.id,
      null,
      { type: x.type, name: x.name },
    );
  }
  for (const k of d["api-keys"]) {
    emit(k.orgId, k.createdAt, user(k.createdByUserId), "apikey.created", "apikey", k.id, null, {
      name: k.name,
      scopes: k.scopes,
      prefix: k.prefix,
    });
  }
  for (const r of d.reports) {
    emit(r.orgId, r.createdAt, user(r.ownerUserId), "report.created", "report", r.id, null, {
      title: r.title,
    });
  }
  for (const j of d["import-jobs"]) {
    emit(j.orgId, j.createdAt, user(j.requestedByUserId), "import.created", "import", j.id, null, {
      fileName: j.fileName,
    });
    emit(
      j.orgId,
      j.finishedAt,
      system,
      `import.${j.status}`,
      "import",
      j.id,
      { status: "processing" },
      { status: j.status, created: j.createdRows, skipped: j.skippedRows, errors: j.errorRows },
    );
  }

  const adminsByOrg = new Map<string, string[]>();
  for (const m of d.memberships)
    if (m.role === "admin" || m.role === "owner")
      adminsByOrg.set(m.orgId, [...(adminsByOrg.get(m.orgId) ?? []), m.userId]);

  for (const e of d.expenses) {
    const by = must(ledger.actors.get(e.id)).createdBy;
    emit(e.orgId, e.createdAt, by, "expense.created", "expense", e.id, null, {
      status: "draft",
      amountMinor: e.amountMinor,
      currency: e.currency,
      merchant: e.merchant,
      categoryId: e.categoryId,
      source: e.source,
    });
    if (e.submittedAt)
      emit(
        e.orgId,
        e.submittedAt,
        user(e.ownerUserId),
        "expense.submitted",
        "expense",
        e.id,
        { status: "draft" },
        { status: "submitted", submittedAt: e.submittedAt },
      );
    if (e.decidedAt) {
      const approved = e.status !== "rejected";
      emit(
        e.orgId,
        e.decidedAt,
        user(must(e.decidedByUserId)),
        approved ? "expense.approved" : "expense.rejected",
        "expense",
        e.id,
        { status: "submitted" },
        { status: approved ? "approved" : "rejected", decisionNote: e.decisionNote },
      );
    }
    if (e.reimbursedAt) {
      const admins = must(adminsByOrg.get(e.orgId));
      const who = at(admins, Number.parseInt(sha256(e.key).slice(0, 4), 16) % admins.length);
      emit(
        e.orgId,
        e.reimbursedAt,
        user(who),
        "expense.reimbursed",
        "expense",
        e.id,
        { status: "approved" },
        { status: "reimbursed", reimbursedAt: e.reimbursedAt },
      );
    }
  }

  const out: AuditEvent[] = [];
  for (const org of ORGS) {
    const rng = Rng.forStream(seed, `audit:${org.slug}`);
    const orgId = id(`org:${org.slug}`);
    const events = drafts
      .filter((x) => x.orgId === orgId)
      .sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0));
    events.forEach(({ sort: _sort, ...ev }, i) => {
      const human = ev.actorType === "user";
      out.push({
        id: id(`audit:${org.slug}:${pad(i + 1, 6)}`),
        ...ev,
        ip:
          ev.actorType === "system"
            ? null
            : `${at(IPS, rng.int(0, IPS.length - 1))}${rng.int(1, 254)}`,
        userAgent: human
          ? at(AGENTS, rng.int(0, AGENTS.length - 1))
          : ev.actorType === "apikey"
            ? "teamspend-erp-sync/2.3"
            : null,
      });
    });
  }
  return out;
}

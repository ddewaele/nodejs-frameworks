import { CURRENCIES, type Currency, convertMinor, EXPONENT, formatRate, rateMicro } from "./fx.ts";
import { id } from "./ids.ts";
import { ORGS, ROSTER } from "./people.ts";
import { Rng } from "./prng.ts";
import { DAY, day, HOUR, iso, MINUTE, NOW, WINDOW_START } from "./time.ts";
import type {
  Category,
  Expense,
  ExpenseSource,
  ExpenseStatus,
  ImportJob,
  ImportRowError,
  Receipt,
  Report,
  Role,
} from "./types.ts";
import { at, must, pad } from "./util.ts";

export const EXPENSES_PER_ORG = 5000;
export const RECEIPTS_PER_ORG = 1500;
export const API_EXPENSES_PER_ORG = 400;
export const EXTERNAL_REF_PER_ORG = 1250;
export const REPORTS_PER_ORG = 15;

const STATUS_COUNTS: readonly [ExpenseStatus, number][] = [
  ["draft", 750],
  ["submitted", 500],
  ["approved", 2750],
  ["rejected", 500],
  ["reimbursed", 500],
];

/** Per-org import history. `cancelled.total` is the file size; the job stopped after processing the rest. */
const IMPORTS: Record<
  string,
  {
    requester: string;
    completed: { created: number; skipped: number; errors: number; at: string };
    cancelled: { created: number; skipped: number; errors: number; total: number; at: string };
    failed: { total: number; errors: number; at: string };
  }
> = {
  acme: {
    requester: "carol",
    completed: { created: 400, skipped: 38, errors: 22, at: "2026-04-14T08:30:00Z" },
    cancelled: { created: 300, skipped: 40, errors: 10, total: 900, at: "2026-07-02T13:00:00Z" },
    failed: { total: 2000, errors: 340, at: "2026-08-19T16:20:00Z" },
  },
  globex: {
    requester: "peggy",
    completed: { created: 300, skipped: 25, errors: 15, at: "2026-04-21T09:10:00Z" },
    cancelled: { created: 150, skipped: 35, errors: 15, total: 600, at: "2026-07-09T11:45:00Z" },
    failed: { total: 1200, errors: 210, at: "2026-08-26T15:05:00Z" },
  },
  initech: {
    requester: "uma",
    completed: { created: 250, skipped: 20, errors: 10, at: "2026-05-05T10:00:00Z" },
    cancelled: { created: 100, skipped: 12, errors: 8, total: 400, at: "2026-07-16T14:30:00Z" },
    failed: { total: 800, errors: 120, at: "2026-09-02T09:40:00Z" },
  },
};

const MERCHANTS: Record<string, readonly string[]> = {
  travel: [
    "Brussels Airlines",
    "NMBS/SNCB",
    "Uber",
    "Bolt",
    "Lufthansa",
    "Eurostar",
    "Thalys",
    "Shell",
    "Q8",
    "Parkeer.be",
    "Taxi Verts",
  ],
  meals: [
    "Delhaize",
    "Colruyt",
    "Le Pain Quotidien",
    "Starbucks",
    "Quick",
    "Exki",
    "Mamma Roma",
    "Brasserie Georges",
    "Pret A Manger",
    "Wasabi",
    "Panos",
  ],
  accommodation: [
    "Hotel Amigo",
    "Ibis Brussels",
    "Booking.com",
    "Airbnb",
    "Radisson Blu",
    "NH Collection",
    "Hampton by Hilton",
  ],
  software: [
    "GitHub",
    "Atlassian",
    "Slack",
    "Figma",
    "JetBrains",
    "Notion",
    "Google Workspace",
    "1Password",
    "Linear",
    "Vercel",
    "AWS",
  ],
  office: ["Bol.com", "Staples", "IKEA", "Brico", "Amazon", "Hubo", "Office Depot", "Coolblue"],
  other: ["Bpost", "DHL", "Proximus", "Telenet", "Orange", "Mobile Vikings", "Fedex"],
};
const DESCRIPTIONS = [
  "Client visit",
  "Team lunch",
  "Sprint planning offsite",
  "Conference ticket",
  "Monthly subscription",
  "Replacement cable",
  "Airport transfer",
  "Workshop materials",
  "Customer dinner",
  "Annual licence",
  "Coffee with prospect",
  "Parking at HQ",
  "Onboarding kit",
  "Quarterly all-hands",
  "Taxi after late deploy",
];
const REJECTION_NOTES = [
  "Receipt missing",
  "Amount does not match receipt",
  "Not covered by travel policy",
  "Wrong category",
  "Duplicate of an earlier claim",
  "Personal expense",
];
const APPROVAL_NOTES = ["Approved", "OK per policy", "Looks good", "Approved, thanks"];
const REPORT_TITLES = [
  "Berlin trip",
  "Q3 offsite",
  "Client onsite Ghent",
  "Conference week",
  "Team building",
  "Hardware refresh",
  "London roadshow",
  "Sales kickoff",
  "Training course",
  "Customer workshop",
  "Office move",
  "Summer event",
  "Board dinner",
  "Partner meeting",
  "Hackathon",
];

export interface SampleFile {
  fileKey: string;
  mimeType: string;
  sizeBytes: number;
}

export interface Ledger {
  expenses: Expense[];
  receipts: Receipt[];
  reports: Report[];
  importJobs: ImportJob[];
  /** Per-expense facts audit generation needs that are not stored on the expense. */
  actors: Map<string, { createdBy: { type: "user" | "apikey"; id: string } }>;
}

interface OrgContext {
  slug: string;
  orgId: string;
  base: Currency;
  categories: Category[];
  members: { userId: string; role: Role }[];
  apiKeyId: string;
}

function amountBaseMajor(rng: Rng): number {
  // log-normal: median 42.00, ~2 % above 1 000.00 (sigma = ln(1000/42) / 2.054), capped below 10 000.
  for (;;) {
    const v = Math.exp(Math.log(42) + 1.5473 * rng.normal());
    if (v < 9999) return Math.max(0.5, v);
  }
}

function pickCategory(rng: Rng, categories: Category[], date: string): Category {
  const weights: [Category, number][] = categories.map((c) => {
    if (c.isArchived) return [c, date < "2026-02-01" ? 2 : 0];
    if (c.isDefault)
      return [
        c,
        { Travel: 20, Meals: 25, Accommodation: 8, Software: 15, Office: 10, Other: 7 }[c.name] ??
          5,
      ];
    return [c, 4];
  });
  return rng.weighted(weights);
}

function merchantFor(rng: Rng, category: Category): string {
  const slug = category.key.split(":")[2] ?? "other";
  return rng.pick(MERCHANTS[slug] ?? MERCHANTS.other ?? []);
}

function pickRole(
  rng: Rng,
  members: OrgContext["members"],
  weights: Partial<Record<Role, number>>,
  exclude?: string,
) {
  const pool = members.filter((m) => m.userId !== exclude && (weights[m.role] ?? 0) > 0);
  return rng.weighted(pool.map((m) => [m, weights[m.role] ?? 0] as const));
}

const clampTime = (ms: number, floor: number): number =>
  Math.max(floor, Math.min(ms, NOW - MINUTE));

export function buildLedger(
  seed: number,
  categories: readonly Category[],
  samples: readonly SampleFile[],
): Ledger {
  const expenses: Expense[] = [];
  const receipts: Receipt[] = [];
  const reports: Report[] = [];
  const importJobs: ImportJob[] = [];
  const actors: Ledger["actors"] = new Map();

  for (const org of ORGS) {
    const rng = Rng.forStream(seed, `ledger:${org.slug}`);
    const orgId = id(`org:${org.slug}`);
    const ctx: OrgContext = {
      slug: org.slug,
      orgId,
      base: org.baseCurrency,
      categories: categories.filter((c) => c.orgId === orgId),
      members: must(ROSTER[org.slug]).map(([k, role]) => ({ userId: id(`user:${k}`), role })),
      apiKeyId: id(`apikey:${org.slug}:full`),
    };
    const plan = must(IMPORTS[org.slug]);
    const requesterId = id(`user:${plan.requester}`);

    // --- skeletons: date, amount, currency, category ------------------------------------------
    const totalDays = Math.floor((NOW - WINDOW_START) / DAY);
    const dates = Array.from({ length: EXPENSES_PER_ORG }, () =>
      day(WINDOW_START + rng.int(0, totalDays) * DAY),
    ).sort();
    const nonBase = CURRENCIES.filter((c) => c !== ctx.base);
    const currencies = rng.shuffle([
      ...Array.from({ length: 4000 }, () => ctx.base),
      ...Array.from({ length: 1000 }, (_, i) => at(nonBase, i % nonBase.length)),
    ]);

    // --- statuses: exact counts, recent expenses lean towards draft/submitted ------------------
    const rank = dates
      .map((_, i) => ({ i, score: i / EXPENSES_PER_ORG + rng.next() * 0.35 }))
      .sort((a, b) => b.score - a.score);
    const status: ExpenseStatus[] = new Array(EXPENSES_PER_ORG);
    let cursor = 0;
    for (const [s, n] of STATUS_COUNTS.slice(0, 2))
      for (let k = 0; k < n; k++) status[at(rank, cursor++).i] = s;
    const rest = rank
      .slice(cursor)
      .map((r) => ({ i: r.i, age: (r.i / EXPENSES_PER_ORG) * 0.8 + rng.next() * 0.5 }))
      .sort((a, b) => a.age - b.age);
    rest.slice(0, 500).forEach((r) => {
      status[r.i] = "reimbursed";
    });
    const decided = rng.shuffle(rest.slice(500).map((r) => r.i));
    decided.forEach((i, k) => {
      status[i] = k < 2750 ? "approved" : "rejected";
    });

    // --- sources -------------------------------------------------------------------------------
    const source: ExpenseSource[] = new Array(EXPENSES_PER_ORG).fill("manual");
    const importJobId: (string | null)[] = new Array(EXPENSES_PER_ORG).fill(null);
    const jobs: {
      key: string;
      spec: {
        status: ImportJob["status"];
        created: number;
        skipped: number;
        errors: number;
        total: number;
        processed: number;
        at: string;
      };
    }[] = [
      {
        key: "completed",
        spec: {
          status: "completed",
          ...plan.completed,
          total: plan.completed.created + plan.completed.skipped + plan.completed.errors,
          processed: plan.completed.created + plan.completed.skipped + plan.completed.errors,
        },
      },
      {
        key: "cancelled",
        spec: {
          status: "cancelled",
          ...plan.cancelled,
          processed: plan.cancelled.created + plan.cancelled.skipped + plan.cancelled.errors,
        },
      },
      {
        key: "failed",
        spec: {
          status: "failed",
          created: 0,
          skipped: 0,
          errors: plan.failed.errors,
          total: plan.failed.total,
          processed: 0,
          at: plan.failed.at,
        },
      },
    ];
    const taken = new Set<number>();
    const importOrder = new Map<number, { jobKey: string; n: number }>();
    for (const { key, spec } of jobs) {
      const eligible = rng.shuffle(
        dates.flatMap((d, i) => (d <= spec.at.slice(0, 10) && !taken.has(i) ? [i] : [])),
      );
      eligible.slice(0, spec.created).forEach((i, n) => {
        taken.add(i);
        source[i] = "import";
        importJobId[i] = id(`import:${org.slug}:${key}`);
        importOrder.set(i, { jobKey: key, n: n + 1 });
      });
    }
    const manualIdx = rng.shuffle(source.flatMap((s, i) => (s === "manual" ? [i] : [])));
    manualIdx.slice(0, API_EXPENSES_PER_ORG).forEach((i) => {
      source[i] = "api";
    });

    // --- external refs: every import + api expense, topped up with manual ones ----------------
    const needRef = new Set<number>(source.flatMap((s, i) => (s !== "manual" ? [i] : [])));
    for (const i of manualIdx.slice(API_EXPENSES_PER_ORG)) {
      if (needRef.size >= EXTERNAL_REF_PER_ORG) break;
      needRef.add(i);
    }

    // --- receipts: 30 %, never on bank-import lines --------------------------------------------
    const receiptIdx = new Set(
      rng.shuffle(source.flatMap((s, i) => (s === "import" ? [] : [i]))).slice(0, RECEIPTS_PER_ORG),
    );

    // --- build expenses ------------------------------------------------------------------------
    const orgExpenses: Expense[] = [];
    for (let i = 0; i < EXPENSES_PER_ORG; i++) {
      const date = at(dates, i);
      const currency = at(currencies, i);
      const category = pickCategory(rng, ctx.categories, date);
      const imp = importOrder.get(i);
      const jobSpec = imp ? must(jobs.find((j) => j.key === imp.jobKey)).spec : undefined;
      const owner = imp
        ? requesterId
        : pickRole(rng, ctx.members, { member: 3, approver: 1.5, admin: 1, owner: 0.5 }).userId;

      const baseMinor = Math.max(1, Math.round(amountBaseMajor(rng) * 10 ** EXPONENT[ctx.base]));
      const micro = rateMicro(date, currency, ctx.base);
      const amountMinor =
        currency === ctx.base
          ? baseMinor
          : Math.max(
              1,
              Math.round(
                ((baseMinor * 1_000_000) / micro) * 10 ** (EXPONENT[currency] - EXPONENT[ctx.base]),
              ),
            );
      const amountBaseMinor = convertMinor(amountMinor, micro, currency, ctx.base);

      // timeline
      let createdAt: number;
      if (imp && jobSpec) createdAt = Date.parse(jobSpec.at) + 60_000 + imp.n * 100;
      else {
        const lag = rng.weighted([
          [0, 60],
          [1, 25],
          [rng.int(2, 4), 15],
        ] as const);
        createdAt = clampTime(
          Date.parse(`${date}T00:00:00Z`) +
            lag * DAY +
            rng.int(7, 21) * HOUR +
            rng.int(0, 59) * MINUTE,
          Date.parse(`${date}T00:00:00Z`),
        );
        createdAt = Math.min(createdAt, NOW - rng.int(30, 360) * MINUTE);
      }
      const st = at(status, i);
      let submittedAt: number | null = null;
      let decidedAt: number | null = null;
      let reimbursedAt: number | null = null;
      if (st !== "draft")
        submittedAt = clampTime(createdAt + rng.int(5, 36 * 60) * MINUTE, createdAt);
      if (st === "approved" || st === "rejected" || st === "reimbursed")
        decidedAt = clampTime(must(submittedAt) + rng.int(60, 96 * 60) * MINUTE, must(submittedAt));
      if (st === "reimbursed")
        reimbursedAt = clampTime(
          must(decidedAt) + rng.int(1, 21) * DAY + rng.int(0, 600) * MINUTE,
          must(decidedAt),
        );

      const decider = decidedAt
        ? pickRole(rng, ctx.members, { approver: 4, admin: 1, owner: 0.5 }, owner).userId
        : null;
      const key = `expense:${org.slug}:${pad(i + 1, 5)}`;
      const jobKeyForRef = imp
        ? ({ completed: "C", cancelled: "X", failed: "F" }[imp.jobKey] ?? "J")
        : "";
      const externalRef = !needRef.has(i)
        ? null
        : imp
          ? `BNK-${org.slug.toUpperCase()}-${jobKeyForRef}-${pad(imp.n, 5)}`
          : source[i] === "api"
            ? `ERP-${org.slug.toUpperCase()}-${pad(i + 1, 6)}`
            : `REF-${org.slug.toUpperCase()}-${pad(i + 1, 6)}`;
      const lastTouch = Math.max(createdAt, submittedAt ?? 0, decidedAt ?? 0, reimbursedAt ?? 0);

      const expense: Expense = {
        id: id(key),
        key,
        orgId,
        ownerUserId: owner,
        categoryId: category.id,
        reportId: null,
        amountMinor,
        currency,
        amountBaseMinor,
        fxRate: formatRate(micro),
        merchant: merchantFor(rng, category),
        description: rng.chance(0.45) ? rng.pick(DESCRIPTIONS) : null,
        expenseDate: date,
        status: st,
        submittedAt: submittedAt === null ? null : iso(submittedAt),
        decidedAt: decidedAt === null ? null : iso(decidedAt),
        decidedByUserId: decider,
        decisionNote:
          st === "rejected"
            ? rng.pick(REJECTION_NOTES)
            : decidedAt && rng.chance(0.25)
              ? rng.pick(APPROVAL_NOTES)
              : null,
        reimbursedAt: reimbursedAt === null ? null : iso(reimbursedAt),
        source: at(source, i),
        importJobId: importJobId[i] ?? null,
        externalRef,
        createdAt: iso(createdAt),
        updatedAt: iso(lastTouch),
        deletedAt: null,
      };
      orgExpenses.push(expense);
      actors.set(expense.id, {
        createdBy:
          expense.source === "api"
            ? { type: "apikey", id: ctx.apiKeyId }
            : { type: "user", id: owner },
      });

      if (receiptIdx.has(i)) {
        const sample = rng.pick(samples);
        const ext = sample.fileKey.split(".").pop() ?? "bin";
        const uploadedAt = Math.min(createdAt + rng.int(1, 10) * MINUTE, NOW - MINUTE);
        const failed = rng.chance(0.01);
        const pending = !failed && uploadedAt > NOW - DAY;
        const fileName = `receipt-${pad(i + 1, 5)}.${ext}`;
        receipts.push({
          id: id(`receipt:${org.slug}:${pad(i + 1, 5)}`),
          expenseId: expense.id,
          storageKey: `receipts/${org.slug}/${pad(i + 1, 5)}/${fileName}`,
          fileKey: sample.fileKey,
          fileName,
          mimeType: sample.mimeType,
          sizeBytes: sample.sizeBytes,
          thumbnailKey: failed || pending ? null : `thumbs/${org.slug}/${pad(i + 1, 5)}.jpg`,
          uploadedAt: iso(uploadedAt),
          processingStatus: failed ? "failed" : pending ? "pending" : "done",
        });
      }
    }

    // --- reports: consecutive expenses of one owner --------------------------------------------
    const ownerIds = ctx.members.map((m) => m.userId);
    for (let r = 0; r < REPORTS_PER_ORG; r++) {
      const owner = at(ownerIds, r % ownerIds.length);
      const mine = orgExpenses.filter(
        (e) => e.ownerUserId === owner && e.reportId === null && e.source !== "import",
      );
      const start = rng.int(0, mine.length - 12);
      const picked = mine.slice(start, start + rng.int(6, 10));
      const key = `report:${org.slug}:${pad(r + 1, 2)}`;
      const createdAt = Math.min(...picked.map((e) => Date.parse(e.createdAt)));
      reports.push({
        id: id(key),
        key,
        orgId,
        ownerUserId: owner,
        title: at(REPORT_TITLES, r),
        createdAt: iso(createdAt),
      });
      for (const e of picked) e.reportId = id(key);
    }
    expenses.push(...orgExpenses);

    // --- import jobs ---------------------------------------------------------------------------
    for (const { key, spec } of jobs) {
      const start = Date.parse(spec.at);
      const finish =
        start +
        (spec.status === "cancelled" ? 90_000 : spec.status === "failed" ? 40_000 : 180_000);
      const rowCount = spec.status === "failed" ? Math.min(100, spec.errors) : spec.errors;
      const rows = [
        ...new Set(Array.from({ length: rowCount * 3 }, () => rng.int(2, spec.total + 1))),
      ]
        .sort((a, b) => a - b)
        .slice(0, rowCount);
      const kinds: readonly [string, string][] = [
        ["date", "Unparseable date"],
        ["amount", "Unparseable amount"],
        ["currency", "Unknown currency"],
        ["merchant", "Missing merchant"],
        ["amount", "Amount over 10 000 000.00"],
      ];
      const rowErrors: ImportRowError[] = rows.map((rowNumber, n) => {
        const [field, message] = at(kinds, n % kinds.length);
        return { rowNumber, field, message };
      });
      const fileName = `statement-${key}.csv`;
      importJobs.push({
        id: id(`import:${org.slug}:${key}`),
        key: `import:${org.slug}:${key}`,
        orgId,
        requestedByUserId: requesterId,
        fileName,
        storageKey: `imports/${org.slug}/${key}/${fileName}`,
        status: spec.status,
        totalRows: spec.total,
        processedRows: spec.processed,
        createdRows: spec.created,
        skippedRows: spec.skipped,
        errorRows: spec.errors,
        createdAt: iso(start - 30_000),
        startedAt: iso(start),
        finishedAt: iso(finish),
        failureReason:
          spec.status === "failed"
            ? `More than 5 % of rows are invalid (${((spec.errors / spec.total) * 100).toFixed(1)} %); nothing was imported`
            : null,
        rowErrors,
      });
    }
  }
  return { expenses, receipts, reports, importJobs, actors };
}

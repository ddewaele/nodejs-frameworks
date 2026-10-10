import type { Currency } from "./fx.ts";
import { id, sha256 } from "./ids.ts";
import type { Rng } from "./prng.ts";
import { DAY, HOUR, iso, NOW } from "./time.ts";
import type {
  Identity,
  Invitation,
  InvitationSecret,
  Membership,
  Organisation,
  Role,
  User,
} from "./types.ts";

/** The 25 users. First name doubles as the key: `user:alice`. */
const PEOPLE: readonly [string, string][] = [
  ["alice", "Alice Martin"],
  ["bob", "Bob Janssens"],
  ["carol", "Carol Peeters"],
  ["dave", "Dave Willems"],
  ["erin", "Erin Claes"],
  ["frank", "Frank Dubois"],
  ["grace", "Grace Hendrickx"],
  ["heidi", "Heidi Maes"],
  ["ivan", "Ivan Jacobs"],
  ["judy", "Judy Mertens"],
  ["ken", "Ken Smets"],
  ["laura", "Laura Goossens"],
  ["mike", "Mike Wouters"],
  ["nina", "Nina De Smet"],
  ["oscar", "Oscar Aerts"],
  ["peggy", "Peggy Lambert"],
  ["quinn", "Quinn Verhoeven"],
  ["rob", "Rob Michiels"],
  ["sybil", "Sybil Hermans"],
  ["trent", "Trent Coppens"],
  ["uma", "Uma Desmet"],
  ["victor", "Victor Bosmans"],
  ["wendy", "Wendy Franck"],
  ["xavier", "Xavier Segers"],
  ["yara", "Yara Lemmens"],
];

const TIMEZONES = [
  "Europe/Brussels",
  "Europe/Brussels",
  "Europe/London",
  "America/New_York",
  "Europe/Amsterdam",
];

export const ORGS: readonly {
  slug: string;
  name: string;
  baseCurrency: Currency;
  createdAt: string;
}[] = [
  { slug: "acme", name: "Acme Corp", baseCurrency: "EUR", createdAt: "2025-06-02T08:00:00.000Z" },
  {
    slug: "globex",
    name: "Globex Corporation",
    baseCurrency: "USD",
    createdAt: "2025-06-16T09:30:00.000Z",
  },
  { slug: "initech", name: "Initech", baseCurrency: "GBP", createdAt: "2025-07-01T10:15:00.000Z" },
];

/** [userKey, role] per org. Exactly one owner each; dave is in all three, ken/grace/heidi in two. */
export const ROSTER: Record<string, readonly [string, Role][]> = {
  acme: [
    ["alice", "owner"],
    ["ken", "admin"],
    ["bob", "approver"],
    ["laura", "approver"],
    ["carol", "member"],
    ["dave", "member"],
    ["grace", "member"],
    ["heidi", "member"],
    ["ivan", "member"],
    ["judy", "member"],
  ],
  globex: [
    ["frank", "owner"],
    ["dave", "admin"],
    ["oscar", "admin"],
    ["mike", "approver"],
    ["nina", "approver"],
    ["peggy", "member"],
    ["quinn", "member"],
    ["grace", "member"],
    ["ken", "member"],
  ],
  initech: [
    ["dave", "owner"],
    ["rob", "admin"],
    ["sybil", "approver"],
    ["trent", "approver"],
    ["uma", "member"],
    ["victor", "member"],
    ["wendy", "member"],
    ["xavier", "member"],
    ["yara", "member"],
    ["heidi", "member"],
  ],
};

/** Providers a user has linked in the dataset. Everyone else can still sign in; see `accountIdFor`. */
const GITHUB_ONLY = new Set(["bob", "ivan", "nina", "rob", "victor"]);
const BOTH = new Set(["dave", "alice"]);

/** Stable provider account id: the numeric Google `sub` or GitHub user id for a user key. */
export function accountIdFor(userKey: string, provider: "google" | "github"): string {
  const n = BigInt(`0x${sha256(`account:${provider}:${userKey}`).slice(0, 12)}`);
  return provider === "google"
    ? (10n ** 20n + (n % 10n ** 20n)).toString().slice(0, 21)
    : String(1_000_000 + Number(n % 9_000_000n));
}

export function buildUsers(rng: Rng): User[] {
  return PEOPLE.map(([key, displayName], i) => {
    const identities: Identity[] = [];
    // erin has no linked identity: she exists as a pre-registered user without memberships.
    if (key !== "erin") {
      if (!GITHUB_ONLY.has(key))
        identities.push({ provider: "google", providerAccountId: accountIdFor(key, "google") });
      if (GITHUB_ONLY.has(key) || BOTH.has(key))
        identities.push({ provider: "github", providerAccountId: accountIdFor(key, "github") });
    }
    return {
      id: id(`user:${key}`),
      key: `user:${key}`,
      email: `${key}@example.test`,
      displayName,
      avatarUrl: `https://avatars.example.test/u/${key}.png`,
      locale: i % 3 === 1 ? "nl" : "en",
      timezone: key === "dave" ? "Europe/Brussels" : rng.pick(TIMEZONES),
      identities,
      createdAt: iso(Date.parse("2025-05-20T00:00:00Z") + i * 2 * DAY + rng.int(0, 10) * HOUR),
    };
  });
}

export function buildOrganisations(): Organisation[] {
  return ORGS.map((o) => ({
    id: id(`org:${o.slug}`),
    key: `org:${o.slug}`,
    name: o.name,
    slug: o.slug,
    baseCurrency: o.baseCurrency,
    createdAt: o.createdAt,
    deletedAt: null,
  }));
}

export function buildMemberships(rng: Rng): Membership[] {
  const out: Membership[] = [];
  for (const org of ORGS) {
    const created = Date.parse(org.createdAt);
    (ROSTER[org.slug] ?? []).forEach(([userKey, role], i) => {
      out.push({
        userId: id(`user:${userKey}`),
        orgId: id(`org:${org.slug}`),
        role,
        // Everyone joined before the expense window opens, so any member can own any expense.
        joinedAt: iso(role === "owner" ? created : created + (i + 1) * DAY + rng.int(0, 8) * HOUR),
      });
    });
  }
  // judy joined through the accepted invitation, so her joinedAt is its acceptedAt.
  const judy = out.find((m) => m.userId === id("user:judy") && m.orgId === id("org:acme"));
  if (judy) judy.joinedAt = "2025-08-03T15:00:00.000Z";
  return out;
}

export function buildInvitations(rng: Rng): {
  invitations: Invitation[];
  secrets: InvitationSecret[];
} {
  const spec: readonly {
    k: string;
    org: string;
    email: string;
    role: Role;
    by: string;
    status: Invitation["status"];
    createdAt: string;
  }[] = [
    {
      k: "erin:acme",
      org: "acme",
      email: "erin@example.test",
      role: "member",
      by: "alice",
      status: "pending",
      createdAt: "2026-10-17T09:00:00Z",
    },
    {
      k: "newcomer:globex",
      org: "globex",
      email: "newcomer@example.test",
      role: "approver",
      by: "frank",
      status: "pending",
      createdAt: "2026-10-18T14:00:00Z",
    },
    {
      k: "amy:globex",
      org: "globex",
      email: "amy@example.test",
      role: "member",
      by: "dave",
      status: "expired",
      createdAt: "2026-09-01T10:00:00Z",
    },
    {
      k: "zed:initech",
      org: "initech",
      email: "zed@example.test",
      role: "member",
      by: "rob",
      status: "expired",
      createdAt: "2026-08-20T10:00:00Z",
    },
    {
      k: "judy:acme",
      org: "acme",
      email: "judy@example.test",
      role: "member",
      by: "alice",
      status: "accepted",
      createdAt: "2025-08-03T10:00:00Z",
    },
    {
      k: "bert:acme",
      org: "acme",
      email: "bert@example.test",
      role: "admin",
      by: "ken",
      status: "revoked",
      createdAt: "2026-06-11T10:00:00Z",
    },
  ];
  const secrets: InvitationSecret[] = [];
  const invitations = spec.map((s) => {
    const key = `invitation:${s.k}`;
    const token = `inv_${rng.hex(40)}`;
    const created = Date.parse(s.createdAt);
    secrets.push({ id: id(key), key, token });
    return {
      id: id(key),
      key,
      orgId: id(`org:${s.org}`),
      email: s.email,
      role: s.role,
      tokenHash: sha256(token),
      invitedByUserId: id(`user:${s.by}`),
      createdAt: iso(created),
      expiresAt: iso(created + 7 * DAY),
      acceptedAt: s.status === "accepted" ? iso(created + 5 * HOUR) : null,
      status: s.status,
    } satisfies Invitation;
  });
  for (const inv of invitations) {
    if (inv.status === "pending" && Date.parse(inv.expiresAt) <= NOW)
      throw new Error(`pending invitation already expired: ${inv.key}`);
    if (inv.status === "expired" && Date.parse(inv.expiresAt) > NOW)
      throw new Error(`expired invitation not expired: ${inv.key}`);
  }
  return { invitations, secrets };
}

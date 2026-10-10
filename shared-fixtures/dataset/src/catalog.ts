import { id } from "./ids.ts";
import { ORGS } from "./people.ts";
import type { Rng } from "./prng.ts";
import type { Budget, Category } from "./types.ts";
import { must } from "./util.ts";

const DEFAULTS: readonly [string, string, number][] = [
  ["Travel", "#2563eb", 2500],
  ["Meals", "#f97316", 1200],
  ["Accommodation", "#8b5cf6", 1800],
  ["Software", "#0ea5e9", 900],
  ["Office", "#64748b", 600],
  ["Other", "#94a3b8", 300],
];

/** Four custom categories per org; the last one is archived. */
const CUSTOM: Record<string, readonly [string, string, number][]> = {
  acme: [
    ["Training", "#16a34a", 700],
    ["Marketing", "#db2777", 900],
    ["Equipment", "#ca8a04", 800],
    ["Legacy Hardware", "#6b7280", 0],
  ],
  globex: [
    ["Client Gifts", "#db2777", 500],
    ["Fuel", "#dc2626", 700],
    ["Conferences", "#16a34a", 1200],
    ["Retired Perks", "#6b7280", 0],
  ],
  initech: [
    ["TPS Reports", "#ca8a04", 300],
    ["Printer Supplies", "#0d9488", 400],
    ["Team Events", "#db2777", 800],
    ["Old Vendor", "#6b7280", 0],
  ],
};

export const slugify = (name: string): string => name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");

export interface CategoryPlan {
  category: Category;
  budgetBase: number;
}

export function buildCategories(): CategoryPlan[] {
  const out: CategoryPlan[] = [];
  for (const org of ORGS) {
    const custom = must(CUSTOM[org.slug]);
    const all = [
      ...DEFAULTS.map((d) => ({ d, isDefault: true })),
      ...custom.map((d) => ({ d, isDefault: false })),
    ];
    all.forEach(({ d: [name, colour, base], isDefault }, i) => {
      const key = `category:${org.slug}:${slugify(name)}`;
      out.push({
        budgetBase: base,
        category: {
          id: id(key),
          key,
          orgId: id(`org:${org.slug}`),
          name,
          colour,
          isArchived: i === all.length - 1,
          isDefault,
        },
      });
    });
  }
  return out;
}

/** Budgets for the 12 months ending with the current month (2025-11 .. 2026-10), archived category excluded. */
export const BUDGET_MONTHS: readonly string[] = Array.from({ length: 12 }, (_, i) => {
  const d = new Date(Date.UTC(2025, 10 + i, 1));
  return d.toISOString().slice(0, 7);
});

export function buildBudgets(plans: readonly CategoryPlan[], rng: Rng): Budget[] {
  const out: Budget[] = [];
  for (const { category, budgetBase } of plans) {
    if (category.isArchived) continue;
    for (const month of BUDGET_MONTHS) {
      const major = Math.round((budgetBase * (0.9 + rng.next() * 0.2)) / 50) * 50;
      out.push({
        id: id(`budget:${category.key.slice("category:".length)}:${month}`),
        orgId: category.orgId,
        categoryId: category.id,
        month,
        amountMinor: major * 100,
      });
    }
  }
  return out;
}

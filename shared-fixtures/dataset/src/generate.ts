import { buildAudit } from "./audit.ts";
import { buildBudgets, buildCategories } from "./catalog.ts";
import { buildLedger, type SampleFile } from "./expenses.ts";
import { buildApiKeys, buildIntegrations, buildNotifications } from "./misc.ts";
import { buildInvitations, buildMemberships, buildOrganisations, buildUsers } from "./people.ts";
import { Rng } from "./prng.ts";
import type { Dataset } from "./types.ts";

export const SEED = 20261010;
export const GENERATOR_VERSION = "1.0.0";

/** Pure and deterministic: same seed and sample files in, byte-identical dataset out. */
export function generateDataset(samples: readonly SampleFile[], seed: number = SEED): Dataset {
  const users = buildUsers(Rng.forStream(seed, "users"));
  const organisations = buildOrganisations();
  const memberships = buildMemberships(Rng.forStream(seed, "memberships"));
  const { invitations, secrets: invitationSecrets } = buildInvitations(
    Rng.forStream(seed, "invitations"),
  );
  const plans = buildCategories();
  const categories = plans.map((p) => p.category);
  const budgets = buildBudgets(plans, Rng.forStream(seed, "budgets"));
  const ledger = buildLedger(seed, categories, samples);
  const integrations = buildIntegrations(seed);
  const { keys, secrets: keySecrets } = buildApiKeys(seed);
  const notifications = buildNotifications(seed, ledger.expenses, ledger.importJobs);

  const withoutAudit = {
    users,
    organisations,
    memberships,
    invitations,
    "invitations.secrets": invitationSecrets,
    categories,
    budgets,
    expenses: ledger.expenses,
    receipts: ledger.receipts,
    reports: ledger.reports,
    "import-jobs": ledger.importJobs,
    integrations,
    "api-keys": keys,
    "api-keys.secrets": keySecrets,
    notifications,
  };
  return { ...withoutAudit, "audit-events": buildAudit(seed, withoutAudit, ledger) };
}

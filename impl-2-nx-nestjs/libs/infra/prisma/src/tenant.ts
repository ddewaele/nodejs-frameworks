import type { PrismaClient } from './generated/client.ts';

/**
 * Tenant isolation lives here and nowhere else (spec §7.1).
 *
 * `forOrg(prisma, orgId)` returns a client in which every query on a tenant-owned model is
 * rewritten to carry `orgId`: reads and updates get it AND-ed into `where`, creates get it
 * stamped on `data`. Operations we have not decided how to scope fail closed.
 * Domain code only ever receives a scoped client, so a missing `where: { orgId }` cannot leak.
 *
 * Not covered, by design: `$queryRaw` / `$executeRaw` bypass query extensions. Raw SQL is
 * forbidden outside this library.
 */
const DIRECT = new Set([
  'Category',
  'Expense',
  'Invitation',
  'Membership',
  'AuditEvent',
]);
/** Models without their own `orgId`: scoped through their parent, read-only through the guard. */
const VIA_EXPENSE = new Set(['Receipt']);

const FILTERED = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
]);

/** Unique-where operations must keep their unique key at the top level of `where`. */
const UNIQUE = new Set(['findUnique', 'findUniqueOrThrow', 'update', 'delete']);

function scoped(
  operation: string,
  where: Record<string, unknown> | undefined,
  scope: Record<string, unknown>,
) {
  return UNIQUE.has(operation)
    ? { ...where, ...scope }
    : { AND: [where ?? {}, scope] };
}

type Args = Record<string, unknown> & {
  where?: Record<string, unknown>;
  data?: unknown;
};

export class TenantScopeError extends Error {}

export function forOrg(prisma: PrismaClient, orgId: string) {
  return prisma.$extends({
    name: 'tenant-scope',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          const a = args as Args;
          if (DIRECT.has(model)) {
            if (FILTERED.has(operation)) {
              a.where = scoped(operation, a.where, { orgId });
            } else if (operation === 'create') {
              a.data = stamp(a.data, orgId);
            } else if (
              operation === 'createMany' ||
              operation === 'createManyAndReturn'
            ) {
              const rows = Array.isArray(a.data) ? a.data : [a.data];
              a.data = rows.map((r) => stamp(r, orgId));
            } else {
              throw new TenantScopeError(
                `${model}.${operation} is not allowed on a tenant-scoped client`,
              );
            }
          } else if (VIA_EXPENSE.has(model)) {
            if (
              ![
                'findMany',
                'findFirst',
                'findFirstOrThrow',
                'findUnique',
                'findUniqueOrThrow',
                'count',
              ].includes(operation)
            ) {
              throw new TenantScopeError(
                `${model}.${operation} must go through its expense`,
              );
            }
            a.where = scoped(operation, a.where, { expense: { orgId } });
          } else if (model === 'Organisation') {
            if (!FILTERED.has(operation) || operation.startsWith('delete')) {
              throw new TenantScopeError(
                `Organisation.${operation} is not allowed on a tenant-scoped client`,
              );
            }
            a.where = scoped(operation, a.where, { id: orgId });
          } else {
            throw new TenantScopeError(
              `${model} is not reachable through a tenant-scoped client`,
            );
          }
          return query(a as never);
        },
      },
    },
  });
}

export type TenantClient = ReturnType<typeof forOrg>;

function stamp(data: unknown, orgId: string): unknown {
  const d = (data ?? {}) as Record<string, unknown>;
  if (d.orgId !== undefined && d.orgId !== orgId) {
    throw new TenantScopeError('data.orgId does not match the tenant scope');
  }
  return { ...d, orgId };
}

import { serve } from "@hono/node-server";
import { Hono } from "hono";

export interface RecordedRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: string;
  timestamp: string;
  /** Mock-specific annotations, e.g. whether an HMAC signature was valid. */
  meta?: Record<string, unknown>;
}

export interface MockOptions {
  name: string;
  /** Apply a POST /__inspect/config body. Throw to reject it with 400. */
  onConfig?: (body: Record<string, unknown>) => void;
  /** Clear mock-specific state; request log is cleared by the kit. */
  onReset?: () => void;
  /** Config currently in effect, returned by GET /__inspect/config. */
  getConfig?: () => unknown;
}

export interface Mock {
  app: Hono;
  /** Attach mock-specific metadata to the request currently being handled. */
  annotate: (c: { get: (k: string) => unknown }, meta: Record<string, unknown>) => void;
}

const SKIP = (path: string) => path.startsWith("/__inspect") || path === "/__health";

/**
 * Conventions shared by every mock (spec 03 §3):
 *   GET /__inspect/requests, DELETE /__inspect/reset, POST /__inspect/config, GET /__health.
 * Every other request is recorded before routing, so failures are visible too.
 */
export function createMock(options: MockOptions): {
  app: Hono;
  requests: RecordedRequest[];
  annotate: (meta: Record<string, unknown>) => void;
} {
  const app = new Hono();
  const requests: RecordedRequest[] = [];
  let current: RecordedRequest | undefined;

  app.use("*", async (c, next) => {
    const path = new URL(c.req.url).pathname;
    if (SKIP(path)) return next();
    const record: RecordedRequest = {
      method: c.req.method,
      path,
      query: Object.fromEntries(new URL(c.req.url).searchParams),
      headers: Object.fromEntries(c.req.raw.headers),
      body: ["GET", "HEAD"].includes(c.req.method) ? "" : await c.req.raw.clone().text(),
      timestamp: new Date().toISOString(),
    };
    requests.push(record);
    current = record;
    return next();
  });

  app.get("/__health", (c) => c.json({ ok: true, mock: options.name }));
  app.get("/__inspect/requests", (c) => c.json(requests));
  app.get("/__inspect/config", (c) => c.json(options.getConfig?.() ?? {}));
  app.delete("/__inspect/reset", (c) => {
    requests.length = 0;
    options.onReset?.();
    return c.body(null, 204);
  });
  app.post("/__inspect/config", async (c) => {
    const body = await c.req.json().catch(() => null);
    if (body === null || typeof body !== "object" || Array.isArray(body))
      return c.json({ error: "body must be a JSON object" }, 400);
    try {
      options.onConfig?.(body as Record<string, unknown>);
    } catch (e) {
      return c.json({ error: (e as Error).message }, 400);
    }
    return c.json(options.getConfig?.() ?? {});
  });

  return {
    app,
    requests,
    annotate: (meta) => {
      if (current) current.meta = { ...current.meta, ...meta };
    },
  };
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** `--port N` / `PORT` / default. */
export function parsePort(argv: readonly string[], fallback: number): number {
  const i = argv.indexOf("--port");
  const raw = i >= 0 ? argv[i + 1] : process.env.PORT;
  const port = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`invalid port: ${raw}`);
  return port;
}

export function parseFlag(argv: readonly string[], flag: string): string | undefined {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
}

export function listen(app: Hono, port: number, name: string): void {
  serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, (info) => {
    console.log(`${name} mock listening on http://localhost:${info.port}`);
  });
}

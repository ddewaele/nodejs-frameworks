import { createHmac, timingSafeEqual } from "node:crypto";
import { createMock, sleep } from "@teamspend/mock-kit";

/**
 * Webhook target (spec 03 §3.4).
 *
 * Signature scheme the sender must use (FR-INT-03):
 *   X-TeamSpend-Timestamp: <unix seconds>
 *   X-TeamSpend-Signature: sha256=<hex HMAC-SHA256 of `${timestamp}.${rawBody}` with the endpoint secret>
 *
 * Config (POST /__inspect/config):
 *   { "secret": "..." }                                        global signing secret
 *   { "hook": "acme-failing", "failTimes": 3, "status": 503 }  next 3 deliveries to that hook fail
 *   { "hook": "x", "timeoutMs": 35000 }                        hold the response for 35 s
 *   { "hook": "x", "redirectTo": "http://..." }                answer 302
 *   { "hook": "x", "secret": "..." }                           per-hook secret, overrides the global one
 */
export interface HookConfig {
  failTimes?: number;
  status?: number;
  timeoutMs?: number;
  redirectTo?: string;
  secret?: string;
}

export type SignatureState = "valid" | "invalid" | "missing" | "unchecked";

export const SIGNATURE_HEADER = "x-teamspend-signature";
export const TIMESTAMP_HEADER = "x-teamspend-timestamp";

export function sign(secret: string, timestamp: string, body: string): string {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

function checkSignature(
  secret: string | undefined,
  headers: Headers,
  body: string,
): SignatureState {
  if (!secret) return "unchecked";
  const given = headers.get(SIGNATURE_HEADER);
  const ts = headers.get(TIMESTAMP_HEADER);
  if (!given || !ts) return "missing";
  const expected = Buffer.from(sign(secret, ts, body));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual)
    ? "valid"
    : "invalid";
}

export function createApp() {
  let secret: string | undefined;
  const hooks = new Map<string, HookConfig>();
  const attempts = new Map<string, number>();

  const mock = createMock({
    name: "webhook-target",
    getConfig: () => ({
      secret: secret ?? null,
      hooks: Object.fromEntries(hooks),
      attempts: Object.fromEntries(attempts),
    }),
    onReset: () => {
      secret = undefined;
      hooks.clear();
      attempts.clear();
    },
    onConfig: (body) => {
      const name = body.hook;
      if (name === undefined) {
        if (typeof body.secret !== "string")
          throw new Error("expected { secret } or { hook, ... }");
        secret = body.secret;
        return;
      }
      if (typeof name !== "string" || name === "")
        throw new Error("hook must be a non-empty string");
      const { hook: _hook, ...rest } = body;
      const next: HookConfig = { ...hooks.get(name) };
      for (const [k, v] of Object.entries(rest)) {
        if ((k === "failTimes" || k === "status" || k === "timeoutMs") && typeof v === "number")
          next[k] = v;
        else if ((k === "redirectTo" || k === "secret") && typeof v === "string") next[k] = v;
        else throw new Error(`unsupported hook option: ${k}`);
      }
      hooks.set(name, next);
    },
  });

  mock.app.post("/hook/:name", async (c) => {
    const name = c.req.param("name");
    const config = hooks.get(name) ?? {};
    const body = await c.req.raw.clone().text();
    const attempt = (attempts.get(name) ?? 0) + 1;
    attempts.set(name, attempt);

    const signature = checkSignature(config.secret ?? secret, c.req.raw.headers, body);
    const ts = Number(c.req.header(TIMESTAMP_HEADER));
    mock.annotate({
      hook: name,
      attempt,
      signature,
      timestampSkewSeconds: Number.isFinite(ts) ? Math.round(Date.now() / 1000 - ts) : null,
    });

    if (config.timeoutMs) await sleep(config.timeoutMs);
    if (config.redirectTo) return c.redirect(config.redirectTo, 302);
    if (config.failTimes && config.failTimes > 0) {
      config.failTimes -= 1;
      return c.json({ ok: false, hook: name, attempt }, (config.status ?? 503) as 503);
    }
    return c.json({ ok: true, hook: name, attempt });
  });

  return mock.app;
}

export const app = createApp();

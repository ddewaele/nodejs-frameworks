import { createHash } from "node:crypto";

/** Fixed namespace for every UUID v5 in the dataset. Never change it. */
export const NAMESPACE = "7d4f1c0e-5b7a-4c1e-9a55-0c7e5a4b2d10";

export function uuidV5(name: string, namespace: string = NAMESPACE): string {
  const ns = Buffer.from(namespace.replaceAll("-", ""), "hex");
  const hash = createHash("sha1").update(ns).update(name, "utf8").digest();
  hash[6] = ((hash[6] as number) & 0x0f) | 0x50;
  hash[8] = ((hash[8] as number) & 0x3f) | 0x80;
  const h = hash.subarray(0, 16).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** Readable key -> stable UUID, e.g. id("user:alice"). */
export const id = (key: string): string => uuidV5(key);

export const sha256 = (data: string | Buffer): string =>
  createHash("sha256").update(data).digest("hex");

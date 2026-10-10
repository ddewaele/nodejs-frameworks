import { describe, expect, it } from "vitest";
import { generateDataset } from "../src/generate.ts";
import {
  ecbDate,
  id,
  rateMicro,
  readDataset,
  readManifest,
  uuidV5,
  verifyChecksums,
  verifyDataset,
} from "../src/index.ts";
import { listSamples, renderDataset } from "../src/io.ts";
import { Rng } from "../src/prng.ts";

describe("ids", () => {
  it("matches the RFC 4122 uuid v5 test vector", () => {
    expect(uuidV5("www.example.com", "6ba7b810-9dad-11d1-80b4-00c04fd430c8")).toBe(
      "2ed6657d-e927-568b-95e1-2665a8aea6a2",
    );
  });
  it("is stable for readable keys", () => {
    expect(id("user:alice")).toBe(id("user:alice"));
    expect(id("user:alice")).not.toBe(id("user:bob"));
  });
});

describe("prng", () => {
  it("is deterministic and streams are independent", () => {
    expect(new Rng(1).next()).toBe(new Rng(1).next());
    expect(Rng.forStream(1, "a").next()).not.toBe(Rng.forStream(1, "b").next());
  });
});

describe("fx", () => {
  it("uses the previous Friday for weekends", () => {
    expect(ecbDate("2026-10-17")).toBe("2026-10-16");
    expect(ecbDate("2026-10-18")).toBe("2026-10-16");
    expect(rateMicro("2026-10-17", "EUR", "USD")).toBe(rateMicro("2026-10-16", "EUR", "USD"));
  });
  it("has identity and inverse rates", () => {
    expect(rateMicro("2026-03-02", "GBP", "GBP")).toBe(1_000_000);
    const r = rateMicro("2026-03-02", "EUR", "USD") * rateMicro("2026-03-02", "USD", "EUR");
    expect(Math.abs(r / 1e12 - 1)).toBeLessThan(1e-5);
  });
});

describe("committed dataset", () => {
  const samples = listSamples();
  const committed = readDataset();

  it("passes the verifier and its checksums", () => {
    expect(verifyChecksums()).toEqual([]);
    expect(
      verifyDataset(committed, new Set(samples.map((s) => s.fileKey)), readManifest()),
    ).toEqual([]);
  });

  it("is reproduced byte for byte by the generator", () => {
    const { manifest } = renderDataset(generateDataset(samples), samples);
    expect(manifest).toEqual(readManifest());
  });

  it("catches tampering", () => {
    const keys = new Set(samples.map((s) => s.fileKey));
    const broken = structuredClone(committed);
    const e = broken.expenses.find((x) => x.status === "approved");
    if (!e) throw new Error("fixture has no approved expense");
    e.decidedByUserId = e.ownerUserId; // self-approval
    e.amountBaseMinor += 1; // money no longer matches its fx rate
    broken.memberships.pop(); // dangling owner / membership
    const problems = verifyDataset(broken, keys);
    expect(problems.some((p) => p.includes("approved own expense"))).toBe(true);
    expect(problems.some((p) => p.includes("amountBaseMinor"))).toBe(true);
    expect(problems.some((p) => p.includes("memberships"))).toBe(true);
  });
});

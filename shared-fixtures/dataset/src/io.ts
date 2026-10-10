import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SampleFile } from "./expenses.ts";
import { GENERATOR_VERSION, SEED } from "./generate.ts";
import { sha256 } from "./ids.ts";
import { iso, NOW } from "./time.ts";
import { DATASET_FILES, type Dataset, type DatasetFile } from "./types.ts";

export const DATA_DIR = join(import.meta.dirname, "..", "data");
export const RECEIPTS_DIR = join(DATA_DIR, "receipts");

export interface Manifest {
  seed: number;
  generatorVersion: string;
  now: string;
  counts: Record<string, number>;
  /** sha256 of every dataset file and every receipt sample, keyed by path relative to data/. */
  checksums: Record<string, string>;
}

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  pdf: "application/pdf",
};

/** One record per line: diff-friendly, and still plain JSON. */
export function serialize(rows: readonly unknown[]): string {
  if (rows.length === 0) return "[]\n";
  return `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`;
}

export function listSamples(dir: string = RECEIPTS_DIR): SampleFile[] {
  return readdirSync(dir)
    .filter((f) => !f.startsWith("."))
    .sort()
    .map((name) => ({
      fileKey: `receipts/${name}`,
      mimeType: MIME[name.split(".").pop() ?? ""] ?? "application/octet-stream",
      sizeBytes: statSync(join(dir, name)).size,
    }));
}

export function buildManifest(
  files: Record<string, string>,
  counts: Record<string, number>,
  samples: readonly SampleFile[],
  dir: string = DATA_DIR,
): Manifest {
  const checksums: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) checksums[name] = sha256(text);
  for (const s of samples) checksums[s.fileKey] = sha256(readFileSync(join(dir, s.fileKey)));
  return {
    seed: SEED,
    generatorVersion: GENERATOR_VERSION,
    now: iso(NOW),
    counts,
    checksums: Object.fromEntries(Object.entries(checksums).sort(([a], [b]) => (a < b ? -1 : 1))),
  };
}

export function renderDataset(
  dataset: Dataset,
  samples: readonly SampleFile[],
  dir: string = DATA_DIR,
) {
  const files: Record<string, string> = {};
  const counts: Record<string, number> = {};
  for (const name of DATASET_FILES) {
    files[`${name}.json`] = serialize(dataset[name]);
    counts[name] = dataset[name].length;
  }
  const manifest = buildManifest(files, counts, samples, dir);
  return { files, manifest };
}

export function writeDataset(
  dataset: Dataset,
  samples: readonly SampleFile[],
  dir: string = DATA_DIR,
): Manifest {
  mkdirSync(dir, { recursive: true });
  const { files, manifest } = renderDataset(dataset, samples, dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  writeFileSync(join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export function readManifest(dir: string = DATA_DIR): Manifest {
  return JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as Manifest;
}

/** Read a single table without loading the (large) rest of the dataset. */
export function readTable<K extends DatasetFile>(name: K, dir: string = DATA_DIR): Dataset[K] {
  return JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8")) as Dataset[K];
}

export function readDataset(dir: string = DATA_DIR): Dataset {
  const out: Record<string, unknown> = {};
  for (const name of DATASET_FILES as readonly DatasetFile[]) {
    out[name] = JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
  }
  return out as unknown as Dataset;
}

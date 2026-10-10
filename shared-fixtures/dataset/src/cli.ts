import { generateDataset } from "./generate.ts";
import { listSamples, writeDataset } from "./io.ts";
import { verifyAll } from "./verify.ts";

const command = process.argv[2];

if (command === "generate") {
  const samples = listSamples();
  if (samples.length === 0)
    throw new Error(
      "No receipt samples found. Run `pnpm --filter @teamspend/dataset receipts` first.",
    );
  const manifest = writeDataset(generateDataset(samples), samples);
  console.log("Dataset written.", manifest.counts);
} else if (command === "verify") {
  const { problems, counts } = verifyAll();
  if (problems.length > 0) {
    console.error(`dataset:verify found ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log("dataset:verify OK", counts);
} else {
  console.error("usage: cli.ts generate | verify");
  process.exit(2);
}

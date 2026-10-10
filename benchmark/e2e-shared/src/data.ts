import { join } from "node:path";
import { id, RECEIPTS_DIR } from "@teamspend/dataset";
import type { ExpenseRef } from "./contract.ts";

/** A seeded expense by its readable dataset key, e.g. `expense:globex:00042`. */
export const seededExpense = (key: string): ExpenseRef => ({ id: id(key) });

/** A syntactically valid id that exists nowhere. */
export const unknownExpense = (): ExpenseRef => ({ id: id("expense:nowhere:00000") });

/** Absolute path of one of the 40 sample receipts, e.g. `sample-01.jpg`. */
export const sampleReceipt = (fileName: string): string => join(RECEIPTS_DIR, fileName);

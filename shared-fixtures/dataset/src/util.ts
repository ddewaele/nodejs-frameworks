/** Index into an array and fail loudly instead of returning undefined. */
export function must<T>(value: T | undefined | null, what = "value"): T {
  if (value === undefined || value === null) throw new Error(`missing ${what}`);
  return value;
}

export function at<T>(items: readonly T[], index: number): T {
  return must(items[index], `item at ${index}`);
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return at(sorted, Math.floor(sorted.length / 2));
}

export const pad = (n: number, width: number): string => String(n).padStart(width, "0");

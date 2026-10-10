import { sha256 } from "./ids.ts";

/**
 * Frozen FX model shared by the dataset generator, the verifier and (later) the fx-rates mock.
 * Rates are quoted ECB-style: units of currency per 1 EUR, as integer micro-units, with a
 * deterministic daily jitter. Weekends use the previous Friday, like the real ECB feed.
 */
export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const EXPONENT: Record<Currency, number> = { EUR: 2, USD: 2, GBP: 2, CHF: 2, JPY: 0 };

const PER_EUR: Record<Currency, number> = { EUR: 1, USD: 1.08, GBP: 0.85, CHF: 0.95, JPY: 163 };

/** Last business day on or before `date` (YYYY-MM-DD). */
export function ecbDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** ECB-style rate: micro-units of `currency` per 1 EUR on `date`. */
export function perEurMicro(date: string, currency: Currency): number {
  if (currency === "EUR") return 1_000_000;
  const day = ecbDate(date);
  const unit = Number.parseInt(sha256(`fx:${day}:${currency}`).slice(0, 8), 16) / 0xffffffff;
  const jitter = (unit - 0.5) * 0.03; // +-1.5 %
  return Math.round(PER_EUR[currency] * (1 + jitter) * 1_000_000);
}

/** Micro-units of `to` per 1 `from` on `date` (cross rate via EUR). */
export function rateMicro(date: string, from: Currency, to: Currency): number {
  if (from === to) return 1_000_000;
  return Math.round((perEurMicro(date, to) * 1_000_000) / perEurMicro(date, from));
}

export function formatRate(micro: number): string {
  return (micro / 1_000_000).toFixed(6);
}

export function parseRate(rate: string): number {
  return Math.round(Number(rate) * 1_000_000);
}

/** Convert minor units of `from` into minor units of `to` using a rate in micro-units. */
export function convertMinor(
  amountMinor: number,
  micro: number,
  from: Currency,
  to: Currency,
): number {
  return Math.round(((amountMinor * micro) / 1_000_000) * 10 ** (EXPONENT[to] - EXPONENT[from]));
}

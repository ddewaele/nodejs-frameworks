/** The fixed "now" every implementation seeds against. Dashboard "current month" is October 2026. */
export const NOW = Date.parse("2026-10-20T12:00:00Z");
/** Expense window: 14 months ending at NOW. */
export const WINDOW_START = Date.parse("2025-08-20T00:00:00Z");

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const iso = (ms: number): string => new Date(ms).toISOString();
export const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

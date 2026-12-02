/**
 * Date ranges for the admin dashboard. Days are UTC calendar days, so totals
 * don't shift with the viewer's time zone (documented in ARCHITECTURE.md).
 */

export const ANALYTICS_RANGES = ["7d", "30d", "90d", "12m"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export const ANALYTICS_RANGE_LABEL: Record<AnalyticsRange, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "12m": "Last 12 months",
};

export function parseRange(value: unknown): AnalyticsRange {
  return ANALYTICS_RANGES.includes(value as AnalyticsRange) ? (value as AnalyticsRange) : "30d";
}

export type Bucket = "day" | "month";

export type RangeBounds = {
  /** Inclusive start, exclusive end (UTC midnight). */
  start: Date;
  end: Date;
  /** The same length just before, for comparison. */
  previousStart: Date;
  previousEnd: Date;
  bucket: Bucket;
  /** Start of every bucket in [start, end), oldest first. */
  buckets: Date[];
};

function utcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86_400_000);
}

function addMonths(d: Date, n: number): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
}

/** The range ending today (today included). */
export function rangeBounds(range: AnalyticsRange, now: Date): RangeBounds {
  const end = addDays(utcDay(now), 1);
  if (range === "12m") {
    // This month and the 11 before it.
    const thisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const first = addMonths(thisMonth, -11);
    const buckets = Array.from({ length: 12 }, (_, i) => addMonths(first, i));
    return {
      start: first,
      end,
      previousStart: addMonths(first, -12),
      previousEnd: first,
      bucket: "month",
      buckets,
    };
  }
  const days = Number.parseInt(range, 10);
  const start = addDays(end, -days);
  return {
    start,
    end,
    previousStart: addDays(start, -days),
    previousEnd: start,
    bucket: "day",
    buckets: Array.from({ length: days }, (_, i) => addDays(start, i)),
  };
}

/** Key a bucket by its UTC date ("2026-07-01"), matching `date_trunc` rows. */
export function bucketKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** One value per bucket, zero where the query returned nothing. */
export function fillSeries<T extends { bucket: Date }>(
  buckets: readonly Date[],
  rows: readonly T[],
  value: (row: T) => number,
): { bucket: Date; value: number }[] {
  const byKey = new Map(rows.map((r) => [bucketKey(r.bucket), value(r)]));
  return buckets.map((bucket) => ({ bucket, value: byKey.get(bucketKey(bucket)) ?? 0 }));
}

/** Change from `previous` to `current` as a fraction (0.25 = +25%), or null when undefined. */
export function change(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / Math.abs(previous);
}

/** Conversion rate as a fraction, or null without traffic data. */
export function conversionRate(orders: number, visitors: number): number | null {
  return visitors > 0 ? orders / visitors : null;
}

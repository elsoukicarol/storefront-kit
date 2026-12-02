/**
 * Date ranges for the admin dashboard. Days are UTC calendar days, so totals
 * don't shift with the viewer's time zone (documented in ARCHITECTURE.md).
 */

export const ANALYTICS_PRESETS = ["today", "7d", "30d", "90d", "12m"] as const;
export type AnalyticsPreset = (typeof ANALYTICS_PRESETS)[number];

export const ANALYTICS_PRESET_LABEL: Record<AnalyticsPreset, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "12m": "Last 12 months",
};

/** Up to two years in a custom range. */
export const MAX_CUSTOM_DAYS = 731;
/** Custom ranges longer than this are charted by month. */
const MAX_DAILY_BUCKETS = 92;

export type AnalyticsRange =
  | { kind: "preset"; preset: AnalyticsPreset }
  /** `from` and `to` are inclusive UTC dates, "YYYY-MM-DD". */
  | { kind: "custom"; from: string; to: string };

/** Keep in step with `rangeQuery`, which leaves the default out of URLs. */
export const DEFAULT_RANGE: AnalyticsRange = { kind: "preset", preset: "30d" };

type Params = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** "2026-12-02" → that UTC midnight, or null if it isn't a real date. */
export function parseDay(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : d;
}

/**
 * Read `?range=7d` or `?range=custom&from=…&to=…`. Returns null for a custom
 * range that isn't valid (so the page can say so); unknown presets fall back
 * to the default.
 */
export function parseRange(params: Params): AnalyticsRange | null {
  const range = first(params.range);
  if (range === "custom") {
    const from = parseDay(first(params.from));
    const to = parseDay(first(params.to));
    if (!from || !to || from > to) return null;
    if ((to.getTime() - from.getTime()) / 86_400_000 + 1 > MAX_CUSTOM_DAYS) return null;
    return { kind: "custom", from: first(params.from)!, to: first(params.to)! };
  }
  return ANALYTICS_PRESETS.includes(range as AnalyticsPreset)
    ? { kind: "preset", preset: range as AnalyticsPreset }
    : DEFAULT_RANGE;
}

/** The query string for a range ("" for the default), for links and exports. */
export function rangeQuery(range: AnalyticsRange): string {
  if (range.kind === "custom") return `range=custom&from=${range.from}&to=${range.to}`;
  return range.preset === "30d" ? "" : `range=${range.preset}`;
}

/** Short text for file names: "7d", "2026-11-01_2026-11-30". */
export function rangeSlug(range: AnalyticsRange): string {
  return range.kind === "custom" ? `${range.from}_${range.to}` : range.preset;
}

export function rangeLabel(range: AnalyticsRange, locale: string): string {
  if (range.kind === "preset") return ANALYTICS_PRESET_LABEL[range.preset];
  const format = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return format.formatRange(parseDay(range.from)!, parseDay(range.to)!);
}

export type Bucket = "hour" | "day" | "month";

export type RangeBounds = {
  /** Inclusive start, exclusive end (UTC). */
  start: Date;
  end: Date;
  /** The same length just before, for comparison. */
  previousStart: Date;
  previousEnd: Date;
  bucket: Bucket;
  /** Start of every bucket in [start, end), oldest first. */
  buckets: Date[];
  /** "vs yesterday", "vs previous 30 days". */
  compareLabel: string;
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

function monthStart(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

function dayBounds(start: Date, end: Date): RangeBounds {
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  let buckets: Date[];
  let bucket: Bucket;
  if (days <= MAX_DAILY_BUCKETS) {
    bucket = "day";
    buckets = Array.from({ length: days }, (_, i) => addDays(start, i));
  } else {
    bucket = "month";
    buckets = [];
    for (let m = monthStart(start); m < end; m = addMonths(m, 1)) buckets.push(m);
  }
  return {
    start,
    end,
    previousStart: addDays(start, -days),
    previousEnd: start,
    bucket,
    buckets,
    compareLabel: days === 1 ? "vs the day before" : `vs previous ${days} days`,
  };
}

/** The UTC bounds of a range; presets end today (today included). */
export function rangeBounds(range: AnalyticsRange, now: Date): RangeBounds {
  if (range.kind === "custom") {
    return dayBounds(parseDay(range.from)!, addDays(parseDay(range.to)!, 1));
  }
  const end = addDays(utcDay(now), 1);
  switch (range.preset) {
    case "today": {
      const start = utcDay(now);
      return {
        start,
        end,
        previousStart: addDays(start, -1),
        previousEnd: start,
        bucket: "hour",
        buckets: Array.from({ length: 24 }, (_, i) => new Date(start.getTime() + i * 3_600_000)),
        compareLabel: "vs yesterday",
      };
    }
    case "12m": {
      // This month and the 11 before it.
      const firstMonth = addMonths(monthStart(now), -11);
      return {
        start: firstMonth,
        end,
        previousStart: addMonths(firstMonth, -12),
        previousEnd: firstMonth,
        bucket: "month",
        buckets: Array.from({ length: 12 }, (_, i) => addMonths(firstMonth, i)),
        compareLabel: "vs previous 12 months",
      };
    }
    default:
      return dayBounds(addDays(end, -Number.parseInt(range.preset, 10)), end);
  }
}

/** Key a bucket by its UTC start to the hour ("2026-07-01T00"), matching `date_trunc` rows. */
export function bucketKey(d: Date): string {
  return d.toISOString().slice(0, 13);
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

/**
 * Keep the biggest `keep` rows and fold the rest into one "Other" row, so a
 * long tail doesn't crowd a chart.
 */
export function foldTail<T>(
  rows: readonly T[],
  keep: number,
  value: (row: T) => number,
  other: (total: number, count: number) => T,
): T[] {
  if (rows.length <= keep + 1) return [...rows];
  const tail = rows.slice(keep);
  return [
    ...rows.slice(0, keep),
    other(
      tail.reduce((n, r) => n + value(r), 0),
      tail.length,
    ),
  ];
}

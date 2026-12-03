import { describe, expect, it } from "vitest";

import {
  bucketKey,
  change,
  conversionRate,
  fillSeries,
  foldTail,
  parseDay,
  parseRange,
  rangeBounds,
  rangeLabel,
  rangeQuery,
  type AnalyticsRange,
} from "./range";

const NOW = new Date("2026-12-02T15:30:00Z");
const preset = (p: "today" | "7d" | "30d" | "90d" | "12m"): AnalyticsRange => ({
  kind: "preset",
  preset: p,
});
const custom = (from: string, to: string): AnalyticsRange => ({ kind: "custom", from, to });

describe("parseRange", () => {
  it("accepts known presets and defaults to 30 days", () => {
    expect(parseRange({ range: "today" })).toEqual(preset("today"));
    expect(parseRange({ range: "12m" })).toEqual(preset("12m"));
    expect(parseRange({ range: "1y" })).toEqual(preset("30d"));
    expect(parseRange({})).toEqual(preset("30d"));
  });

  it("accepts a valid custom range", () => {
    expect(parseRange({ range: "custom", from: "2026-11-01", to: "2026-11-30" })).toEqual(
      custom("2026-11-01", "2026-11-30"),
    );
    expect(parseRange({ range: "custom", from: "2026-11-05", to: "2026-11-05" })).toEqual(
      custom("2026-11-05", "2026-11-05"),
    );
  });

  it("returns null for a custom range that isn't valid", () => {
    expect(parseRange({ range: "custom", from: "2026-11-30", to: "2026-11-01" })).toBeNull();
    expect(parseRange({ range: "custom", from: "2026-02-30", to: "2026-03-01" })).toBeNull();
    expect(parseRange({ range: "custom", from: "nope", to: "2026-03-01" })).toBeNull();
    expect(parseRange({ range: "custom", from: "2020-01-01", to: "2026-01-01" })).toBeNull();
  });
});

describe("parseDay", () => {
  it("only accepts real calendar dates", () => {
    expect(parseDay("2028-02-29")?.toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(parseDay("2027-02-29")).toBeNull();
    expect(parseDay("2027-2-1")).toBeNull();
  });
});

describe("rangeBounds", () => {
  it("covers N whole UTC days ending today, with the same span before it", () => {
    const b = rangeBounds(preset("7d"), NOW);
    expect(b.start.toISOString()).toBe("2026-11-26T00:00:00.000Z");
    expect(b.end.toISOString()).toBe("2026-12-03T00:00:00.000Z");
    expect(b.previousStart.toISOString()).toBe("2026-11-19T00:00:00.000Z");
    expect(b.previousEnd).toEqual(b.start);
    expect(b.bucket).toBe("day");
    expect(b.buckets).toHaveLength(7);
    expect(bucketKey(b.buckets.at(-1)!)).toBe("2026-12-02T00");
    expect(b.compareLabel).toBe("vs previous 7 days");
  });

  it("charts today by the hour and compares it with yesterday", () => {
    const b = rangeBounds(preset("today"), NOW);
    expect(b.start.toISOString()).toBe("2026-12-02T00:00:00.000Z");
    expect(b.previousStart.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(b.bucket).toBe("hour");
    expect(b.buckets).toHaveLength(24);
    expect(bucketKey(b.buckets[15]!)).toBe("2026-12-02T15");
    expect(b.compareLabel).toBe("vs yesterday");
  });

  it("uses this month and the 11 before it for 12 months", () => {
    const b = rangeBounds(preset("12m"), NOW);
    expect(b.bucket).toBe("month");
    expect(b.buckets).toHaveLength(12);
    expect(bucketKey(b.start)).toBe("2026-01-01T00");
    expect(bucketKey(b.previousStart)).toBe("2025-01-01T00");
    expect(b.end.toISOString()).toBe("2026-12-03T00:00:00.000Z");
  });

  it("includes both ends of a custom range", () => {
    const b = rangeBounds(custom("2026-11-01", "2026-11-30"), NOW);
    expect(b.start.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(b.end.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(b.previousStart.toISOString()).toBe("2026-10-02T00:00:00.000Z");
    expect(b.buckets).toHaveLength(30);
    expect(b.compareLabel).toBe("vs previous 30 days");
    expect(rangeBounds(custom("2026-11-05", "2026-11-05"), NOW).compareLabel).toBe(
      "vs the day before",
    );
  });

  it("charts long custom ranges by month", () => {
    const b = rangeBounds(custom("2026-01-15", "2026-06-10"), NOW);
    expect(b.bucket).toBe("month");
    expect(b.buckets.map(bucketKey)).toEqual([
      "2026-01-01T00",
      "2026-02-01T00",
      "2026-03-01T00",
      "2026-04-01T00",
      "2026-05-01T00",
      "2026-06-01T00",
    ]);
  });
});

describe("rangeQuery and rangeLabel", () => {
  it("round-trips through the URL and leaves the default out", () => {
    expect(rangeQuery(preset("30d"))).toBe("");
    expect(rangeQuery(preset("today"))).toBe("range=today");
    const r = custom("2026-11-01", "2026-11-30");
    expect(parseRange(Object.fromEntries(new URLSearchParams(rangeQuery(r))))).toEqual(r);
  });

  it("names custom ranges by their dates", () => {
    expect(rangeLabel(preset("7d"), "en-US")).toBe("Last 7 days");
    expect(rangeLabel(custom("2026-11-01", "2026-11-30"), "en-US")).toMatch(/Nov 1.+30, 2026/);
  });
});

describe("fillSeries", () => {
  it("puts zero where a bucket has no rows", () => {
    const b = rangeBounds(preset("7d"), NOW);
    const series = fillSeries(
      b.buckets,
      [{ bucket: new Date("2026-11-30T00:00:00Z"), n: 5 }],
      (r) => r.n,
    );
    expect(series.map((s) => s.value)).toEqual([0, 0, 0, 0, 5, 0, 0]);
  });
});

describe("foldTail", () => {
  const other = (total: number, count: number) => ({ name: `Other ${count}`, v: total });
  it("folds everything past `keep` into one row", () => {
    const rows = [5, 4, 3, 2, 1].map((v) => ({ name: String(v), v }));
    expect(foldTail(rows, 2, (r) => r.v, other)).toEqual([
      { name: "5", v: 5 },
      { name: "4", v: 4 },
      { name: "Other 3", v: 6 },
    ]);
  });
  it("doesn't fold a single leftover row", () => {
    const rows = [3, 2, 1].map((v) => ({ name: String(v), v }));
    expect(foldTail(rows, 2, (r) => r.v, other)).toHaveLength(3);
  });
});

describe("change and conversionRate", () => {
  it("returns a fraction, or null when there is nothing to compare with", () => {
    expect(change(150, 100)).toBe(0.5);
    expect(change(50, 100)).toBe(-0.5);
    expect(change(0, 0)).toBe(0);
    expect(change(10, 0)).toBeNull();
  });
  it("needs visitors to compute a rate", () => {
    expect(conversionRate(3, 100)).toBe(0.03);
    expect(conversionRate(3, 0)).toBeNull();
  });
});

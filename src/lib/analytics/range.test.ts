import { describe, expect, it } from "vitest";

import { bucketKey, change, conversionRate, fillSeries, parseRange, rangeBounds } from "./range";

const NOW = new Date("2026-12-02T15:30:00Z");

describe("parseRange", () => {
  it("accepts known presets and defaults to 30 days", () => {
    expect(parseRange("7d")).toBe("7d");
    expect(parseRange("12m")).toBe("12m");
    expect(parseRange("1y")).toBe("30d");
    expect(parseRange(undefined)).toBe("30d");
  });
});

describe("rangeBounds", () => {
  it("covers N whole UTC days ending today, with the same span before it", () => {
    const b = rangeBounds("7d", NOW);
    expect(b.start.toISOString()).toBe("2026-11-26T00:00:00.000Z");
    expect(b.end.toISOString()).toBe("2026-12-03T00:00:00.000Z");
    expect(b.previousStart.toISOString()).toBe("2026-11-19T00:00:00.000Z");
    expect(b.previousEnd).toEqual(b.start);
    expect(b.bucket).toBe("day");
    expect(b.buckets).toHaveLength(7);
    expect(bucketKey(b.buckets.at(-1)!)).toBe("2026-12-02");
  });

  it("uses this month and the 11 before it for 12 months", () => {
    const b = rangeBounds("12m", NOW);
    expect(b.bucket).toBe("month");
    expect(b.buckets).toHaveLength(12);
    expect(bucketKey(b.start)).toBe("2026-01-01");
    expect(bucketKey(b.previousStart)).toBe("2025-01-01");
    expect(b.end.toISOString()).toBe("2026-12-03T00:00:00.000Z");
  });
});

describe("fillSeries", () => {
  it("puts zero where a bucket has no rows", () => {
    const b = rangeBounds("7d", NOW);
    const series = fillSeries(
      b.buckets,
      [{ bucket: new Date("2026-11-30T00:00:00Z"), n: 5 }],
      (r) => r.n,
    );
    expect(series.map((s) => s.value)).toEqual([0, 0, 0, 0, 5, 0, 0]);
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

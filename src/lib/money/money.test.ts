import { describe, expect, it } from "vitest";

import {
  convertFromBase,
  convertToBase,
  discountPercent,
  formatMoney,
  minorUnits,
  resolvePrice,
  resolvePriceRange,
  type CurrencyContext,
} from "./money";

const usd: CurrencyContext = {
  code: "USD",
  locale: "en-US",
  rate: 1,
  rounding: "none",
  baseCode: "USD",
};
const eur = (rounding: CurrencyContext["rounding"]): CurrencyContext => ({
  code: "EUR",
  locale: "de-DE",
  rate: 0.92,
  rounding,
  baseCode: "USD",
});
const jpy: CurrencyContext = {
  code: "JPY",
  locale: "ja-JP",
  rate: 150,
  rounding: "x.99",
  baseCode: "USD",
};

describe("minorUnits / formatMoney", () => {
  it("knows decimal places per currency", () => {
    expect(minorUnits("USD")).toBe(2);
    expect(minorUnits("JPY")).toBe(0);
    expect(minorUnits("KWD")).toBe(3);
  });

  it("formats with the store locale", () => {
    expect(formatMoney(123456, "USD", "en-US")).toBe("$1,234.56");
    expect(formatMoney(1999, "EUR", "de-DE")).toMatch(/^19,99\s€$/);
    expect(formatMoney(1500, "JPY", "en-US")).toBe("¥1,500");
  });
});

describe("convertFromBase", () => {
  it("is the identity for the base currency", () => {
    expect(convertFromBase(2599, usd)).toBe(2599);
  });

  it("converts and rounds to the nearest minor unit by default", () => {
    expect(convertFromBase(2500, eur("none"))).toBe(2300); // 25.00 × 0.92
    expect(convertFromBase(1999, eur("none"))).toBe(1839); // 18.3908 → 18.39
  });

  it("applies rounding rules", () => {
    expect(convertFromBase(2550, eur("whole"))).toBe(2400); // 23.46 → 24.00
    expect(convertFromBase(2550, eur("x.99"))).toBe(2399); // 23.46 → 23.99
    expect(convertFromBase(2550, eur("x.95"))).toBe(2395); // 23.46 → 23.95
    expect(convertFromBase(2717, eur("x.99"))).toBe(2599); // 24.9964 → 25.00 → 25.99
  });

  it("never rounds below the converted price", () => {
    expect(convertFromBase(2609, eur("x.99"))).toBe(2499); // 24.0028 → 24.00 → 24.99
    expect(convertFromBase(2608, eur("x.99"))).toBe(2399); // 23.9936 → 23.99 stays
  });

  it("handles zero-decimal currencies (x.99 falls back to whole units)", () => {
    expect(convertFromBase(1999, jpy)).toBe(2999); // 19.99 × 150 = 2998.5 → 2999
  });

  it("round-trips approximately back to base", () => {
    expect(convertToBase(convertFromBase(5000, eur("none")), eur("none"))).toBe(5000);
  });
});

describe("resolvePrice", () => {
  const source = {
    priceCents: 3000,
    compareAtPriceCents: 4000,
    prices: [{ currency: "GBP", priceCents: 2500, compareAtPriceCents: null }],
  };
  const gbp: CurrencyContext = {
    code: "GBP",
    locale: "en-GB",
    rate: 0.79,
    rounding: "none",
    baseCode: "USD",
  };

  it("prefers the admin's manual price for the currency", () => {
    expect(resolvePrice(source, gbp)).toEqual({ priceCents: 2500, compareAtPriceCents: null });
  });

  it("converts base price and compare-at otherwise", () => {
    expect(resolvePrice(source, eur("none"))).toEqual({
      priceCents: 2760,
      compareAtPriceCents: 3680,
    });
  });

  it("drops a compare-at price that isn't higher than the price", () => {
    expect(
      resolvePrice({ priceCents: 3000, compareAtPriceCents: 3000 }, usd).compareAtPriceCents,
    ).toBeNull();
    expect(
      resolvePrice({ priceCents: 3000, compareAtPriceCents: 2000 }, usd).compareAtPriceCents,
    ).toBeNull();
  });

  it("computes a price range across variants", () => {
    const range = resolvePriceRange(
      [
        { priceCents: 3000, compareAtPriceCents: null },
        { priceCents: 2000, compareAtPriceCents: 2500 },
      ],
      usd,
    );
    expect(range).toEqual({ min: { priceCents: 2000, compareAtPriceCents: 2500 }, maxCents: 3000 });
    expect(resolvePriceRange([], usd)).toBeNull();
  });

  it("computes the discount percentage", () => {
    expect(discountPercent({ priceCents: 7500, compareAtPriceCents: 10000 })).toBe(25);
    expect(discountPercent({ priceCents: 7500, compareAtPriceCents: null })).toBeNull();
  });
});

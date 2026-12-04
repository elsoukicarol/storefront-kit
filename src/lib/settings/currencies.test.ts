import { describe, expect, it } from "vitest";

import {
  currencyName,
  currencyOptions,
  currencySchema,
  examplePrice,
  isCurrencyCode,
} from "./currencies";

describe("isCurrencyCode", () => {
  it("accepts real ISO codes only", () => {
    expect(isCurrencyCode("EUR")).toBe(true);
    expect(isCurrencyCode("JPY")).toBe(true);
    expect(isCurrencyCode("eur")).toBe(false);
    expect(isCurrencyCode("XYZ")).toBe(false);
    expect(isCurrencyCode("EURO")).toBe(false);
  });
});

describe("currencySchema", () => {
  const valid = { code: "cad", exchangeRate: "1.37", rounding: "x.99", isEnabled: true } as const;

  it("normalizes the code and keeps the rate exact", () => {
    expect(currencySchema.parse(valid)).toEqual({ ...valid, code: "CAD" });
    expect(currencySchema.parse({ ...valid, exchangeRate: "0.00012345" }).exchangeRate).toBe(
      "0.00012345",
    );
  });

  it.each([
    ["0", "above 0"],
    ["-1", "like 0.92"],
    ["1,5", "like 0.92"],
    ["1.123456789", "up to 8 decimals"],
    ["abc", "like 0.92"],
  ])("rejects the rate %s", (exchangeRate, message) => {
    const result = currencySchema.safeParse({ ...valid, exchangeRate });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain(message);
  });

  it("rejects unknown codes and rounding rules", () => {
    expect(currencySchema.safeParse({ ...valid, code: "ZZZ" }).success).toBe(false);
    expect(currencySchema.safeParse({ ...valid, rounding: "x.49" }).success).toBe(false);
  });
});

describe("examplePrice", () => {
  it("converts and rounds like the storefront", () => {
    expect(examplePrice(2400, "USD", { code: "CAD", exchangeRate: "1.37", rounding: "x.99" })).toBe(
      3299,
    );
    expect(examplePrice(2400, "USD", { code: "CAD", exchangeRate: "1.37", rounding: "none" })).toBe(
      3288,
    );
    // Zero-decimal currency.
    expect(examplePrice(2400, "USD", { code: "JPY", exchangeRate: "150", rounding: "none" })).toBe(
      3600,
    );
  });

  it("returns null while the rate is half-typed", () => {
    expect(examplePrice(2400, "USD", { code: "CAD", exchangeRate: "", rounding: "none" })).toBe(
      null,
    );
  });
});

describe("names", () => {
  it("names currencies in the admin's language and leaves out ones in use", () => {
    expect(currencyName("EUR", "en-US")).toBe("Euro");
    const options = currencyOptions("en-US", ["USD", "EUR"]);
    expect(options.some((o) => o.code === "EUR")).toBe(false);
    expect(options.find((o) => o.code === "CAD")?.name).toBe("Canadian Dollar");
  });
});

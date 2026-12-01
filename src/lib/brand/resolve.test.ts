import { describe, expect, it } from "vitest";

import { testBrand } from "./fixtures";
import { deepMerge, resolveBrand } from "./resolve";

describe("deepMerge", () => {
  it("merges nested objects and replaces arrays/primitives", () => {
    expect(deepMerge({ a: { b: 1, c: 2 }, list: [1, 2] }, { a: { c: 3 }, list: [9] })).toEqual({
      a: { b: 1, c: 3 },
      list: [9],
    });
  });

  it("ignores undefined and null in the patch", () => {
    expect(deepMerge({ a: 1, b: { c: 2 } }, { a: undefined, b: null })).toEqual({
      a: 1,
      b: { c: 2 },
    });
  });

  it("does not mutate its inputs", () => {
    const base = { a: { b: 1 } };
    deepMerge(base, { a: { b: 2 } });
    expect(base).toEqual({ a: { b: 1 } });
  });
});

describe("resolveBrand", () => {
  it("returns the defaults when there are no overrides", () => {
    for (const overrides of [undefined, null, {}, "garbage", []]) {
      const { brand, rejectedKeys } = resolveBrand(testBrand, overrides);
      expect(brand.name).toBe("Test Store");
      expect(rejectedKeys).toEqual([]);
    }
  });

  it("applies admin overrides over config defaults, deeply", () => {
    const { brand } = resolveBrand(testBrand, {
      name: "Renamed",
      colors: { primary: "#ABCDEF" },
      features: { reviews: false },
    });
    expect(brand.name).toBe("Renamed");
    expect(brand.colors.primary).toBe("#abcdef");
    expect(brand.colors.accent).toBe("#ff6600"); // untouched sibling kept
    expect(brand.features).toEqual({
      reviews: false,
      wishlist: true,
      coupons: true,
      guestCheckout: true,
    });
  });

  it("drops only the invalid keys and keeps the rest", () => {
    const { brand, rejectedKeys } = resolveBrand(testBrand, {
      name: "Still applied",
      colors: { primary: "not-a-color" },
      payments: { stripe: { enabled: false } }, // not overridable
      unknownKey: true,
    });
    expect(brand.name).toBe("Still applied");
    expect(brand.colors.primary).toBe("#112233");
    expect(brand.payments.stripe.enabled).toBe(true);
    expect(rejectedKeys.sort()).toEqual(["colors", "payments", "unknownKey"]);
  });

  it("throws if the config defaults themselves are invalid", () => {
    expect(() => resolveBrand({ ...testBrand, name: "" }, undefined)).toThrow();
  });
});

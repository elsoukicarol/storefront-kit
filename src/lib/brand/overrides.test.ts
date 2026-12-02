import { describe, expect, it } from "vitest";

import { testBrand } from "./fixtures";
import {
  cleanBrandForm,
  contrastWarnings,
  EDITABLE_BRAND_KEYS,
  overridesFromForm,
  type BrandForm,
} from "./overrides";
import { resolveBrand } from "./resolve";
import { brandSchema } from "./schema";

const defaults = brandSchema.parse(testBrand);
const form = (): BrandForm =>
  structuredClone(
    Object.fromEntries(EDITABLE_BRAND_KEYS.map((k) => [k, defaults[k]])) as BrandForm,
  );

describe("overridesFromForm", () => {
  it("stores nothing when the form matches the defaults", () => {
    expect(overridesFromForm(defaults, form(), {})).toEqual({});
  });

  it("stores only the changed values", () => {
    const f = form();
    f.name = "Northwind";
    f.colors.primary = "#2a6f4e";
    expect(overridesFromForm(defaults, f, {})).toEqual({
      name: "Northwind",
      colors: { primary: "#2a6f4e" },
    });
  });

  it("drops an override once the value is back to the default", () => {
    expect(overridesFromForm(defaults, form(), { name: "Old" })).toEqual({});
  });

  it("keeps overrides for settings the form doesn't edit", () => {
    expect(overridesFromForm(defaults, form(), { currency: { locale: "en-GB" } })).toEqual({
      currency: { locale: "en-GB" },
    });
  });

  it("round-trips through resolveBrand", () => {
    const f = form();
    f.fonts.heading = "lora";
    f.radius = 1;
    const { brand, rejectedKeys } = resolveBrand(testBrand, overridesFromForm(defaults, f, {}));
    expect(rejectedKeys).toEqual([]);
    expect(brand.fonts.heading).toBe("lora");
    expect(brand.radius).toBe(1);
  });
});

describe("cleanBrandForm", () => {
  it("treats blank optional fields as not set", () => {
    const f = form();
    f.social = { instagram: "" };
    f.contact.phone = "";
    const cleaned = cleanBrandForm(f);
    expect(cleaned.social).toEqual({});
    expect(cleaned.contact.phone).toBeUndefined();
  });
});

describe("contrastWarnings", () => {
  it("is quiet for a readable palette", () => {
    expect(contrastWarnings(defaults.colors)).toEqual([]);
  });
  it("flags low-contrast text", () => {
    const pairs = contrastWarnings({
      ...defaults.colors,
      foreground: "#cccccc",
      background: "#ffffff",
    });
    expect(pairs.map((p) => p.pair)).toContain("Text on background");
  });
});

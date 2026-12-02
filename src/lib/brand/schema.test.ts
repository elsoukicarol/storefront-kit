import { describe, expect, it } from "vitest";

import brandConfig from "../../../brand.config";
import { testBrand } from "./fixtures";
import { brandOverridesSchema, brandSchema } from "./schema";

describe("brandSchema", () => {
  it("accepts the shipped brand.config.ts", () => {
    expect(brandSchema.safeParse(brandConfig).success).toBe(true);
  });

  it("normalizes hex colors to lowercase", () => {
    expect(brandSchema.parse(testBrand).colors.secondary).toBe("#eeeeee");
  });

  it.each([
    ["short hex color", { colors: { ...testBrand.colors, primary: "#123" } }],
    ["named color", { colors: { ...testBrand.colors, primary: "red" } }],
    ["unknown font", { fonts: { heading: "comic-sans", body: "inter" } }],
    ["lowercase currency", { currency: { base: "usd", locale: "en-US" } }],
    ["invalid locale", { currency: { base: "USD", locale: "not a locale" } }],
    ["title template without %s", { seo: { ...testBrand.seo, titleTemplate: "Test" } }],
    ["relative logo path", { logo: { default: "brand/logo.svg" } }],
    ["javascript: social link", { social: { instagram: "javascript:alert(1)" } }],
    ["radius out of range", { radius: 5 }],
  ])("rejects %s", (_label, patch) => {
    expect(brandSchema.safeParse({ ...testBrand, ...patch }).success).toBe(false);
  });
});

describe("brandOverridesSchema", () => {
  it("accepts partial nested overrides", () => {
    expect(brandOverridesSchema.safeParse({ colors: { primary: "#000000" } }).success).toBe(true);
    expect(brandOverridesSchema.safeParse({}).success).toBe(true);
  });

  it("does not allow overriding payment defaults", () => {
    expect(brandOverridesSchema.shape).not.toHaveProperty("payments");
  });
});

import { describe, expect, it } from "vitest";

import { countryOptions, regionName } from "./countries";
import {
  addressSchema,
  fieldErrors,
  passwordResetSchema,
  safeCallbackUrl,
  signUpSchema,
} from "./schemas";

const address = {
  firstName: "Ada",
  lastName: "Lovelace",
  line1: "1 Main St",
  city: "Springfield",
  postalCode: "12345",
  country: "DE",
};

describe("signUpSchema", () => {
  it("normalizes email and reads the consent checkbox", () => {
    const parsed = signUpSchema.parse({
      name: " Ada ",
      email: "  Ada@Example.COM ",
      password: "long-enough-pw",
      marketingConsent: "on",
    });
    expect(parsed).toMatchObject({ name: "Ada", email: "ada@example.com", marketingConsent: true });
    expect(
      signUpSchema.parse({ name: "A", email: "a@b.co", password: "long-enough-pw" })
        .marketingConsent,
    ).toBe(false);
  });

  it("rejects short passwords with a field message", () => {
    const result = signUpSchema.safeParse({ name: "A", email: "a@b.co", password: "short" });
    expect(result.success).toBe(false);
    if (!result.success) expect(fieldErrors(result.error).password).toMatch(/at least/);
  });
});

describe("passwordResetSchema", () => {
  it("requires matching passwords", () => {
    const result = passwordResetSchema.safeParse({
      token: "x".repeat(40),
      password: "long-enough-pw",
      confirmPassword: "different-pw!",
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(fieldErrors(result.error).confirmPassword).toBeDefined();
  });
});

describe("addressSchema", () => {
  it("turns blank optional fields into null", () => {
    const parsed = addressSchema.parse({ ...address, company: "", line2: "  " });
    expect(parsed.company).toBeNull();
    expect(parsed.line2).toBeNull();
    expect(parsed.isDefaultShipping).toBe(false);
  });

  it("requires a known subdivision where tax depends on it", () => {
    expect(addressSchema.safeParse({ ...address, country: "US" }).success).toBe(false);
    expect(addressSchema.safeParse({ ...address, country: "US", region: "CA" }).success).toBe(
      false,
    );
    expect(addressSchema.safeParse({ ...address, country: "US", region: "US-CA" }).success).toBe(
      true,
    );
    // Elsewhere the region is optional free text.
    expect(addressSchema.safeParse({ ...address, region: "Bavaria" }).success).toBe(true);
  });

  it("rejects unknown countries", () => {
    expect(addressSchema.safeParse({ ...address, country: "XX" }).success).toBe(false);
  });
});

describe("countries", () => {
  it("names countries and regions", () => {
    expect(countryOptions("en-US").find((c) => c.code === "DE")?.name).toBe("Germany");
    expect(regionName("US", "US-NY")).toBe("New York");
    expect(regionName("DE", "Bavaria")).toBe("Bavaria");
  });
});

describe("safeCallbackUrl", () => {
  it.each([
    ["/account/orders", "/account/orders"],
    ["/products/tee?variant=1", "/products/tee?variant=1"],
    ["https://evil.example", "/fallback"],
    ["//evil.example", "/fallback"],
    ["/\\evil.example", "/fallback"],
    ["javascript:alert(1)", "/fallback"],
    [undefined, "/fallback"],
  ])("%s → %s", (input, expected) => {
    expect(safeCallbackUrl(input, "/fallback")).toBe(expected);
  });
});

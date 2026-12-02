/**
 * Validation for shipping, tax and payment settings. Pure; the admin forms
 * and the server actions use the same schemas.
 */
import { z } from "zod";

import { COUNTRY_CODES, isKnownRegion, REGIONS, type CountryCode } from "@/lib/account/countries";

const COUNTRY_SET = new Set<string>(COUNTRY_CODES);

/**
 * "us, ca\nUS-CA" → ["US", "CA", "US-CA"] plus anything that isn't a known
 * country or (for countries with listed regions) region code.
 */
export function parseAreas(text: string): { areas: string[]; invalid: string[] } {
  const areas: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const code = raw.trim().toUpperCase();
    if (!code) continue;
    if (areas.includes(code)) continue;
    if (isValidArea(code)) areas.push(code);
    else invalid.push(raw.trim());
  }
  return { areas, invalid };
}

export function isValidArea(code: string): boolean {
  const [country, region] = code.split(/-(.*)/s);
  if (!country || !COUNTRY_SET.has(country)) return false;
  if (code.length === 2) return true;
  // Only regions checkout can ask for (listed subdivisions) can ever match an address.
  return !!region && !!REGIONS[country as CountryCode] && isKnownRegion(country, code);
}

const name = (what: string) =>
  z.string().trim().min(1, `Enter a ${what}.`).max(80, "Keep it under 80 characters.");

const cents = z.int("Enter an amount.").min(0, "Can't be negative.").max(100_000_000);
const optionalCents = cents.nullable();

export const shippingZoneSchema = z.object({
  id: z.string().min(1).nullable(),
  name: name("zone name"),
  areas: z
    .string()
    .max(5_000)
    .transform((text, ctx) => {
      const { areas, invalid } = parseAreas(text);
      if (invalid.length > 0) {
        ctx.addIssue({
          code: "custom",
          message: `Unknown ${invalid.length === 1 ? "code" : "codes"}: ${invalid.slice(0, 5).join(", ")}. Use country codes like US or DE, or regions like US-CA.`,
        });
        return z.NEVER;
      }
      if (areas.length === 0) {
        ctx.addIssue({ code: "custom", message: "Add at least one country or region." });
        return z.NEVER;
      }
      return areas;
    }),
});
export type ShippingZoneInput = z.input<typeof shippingZoneSchema>;

export const SHIPPING_RATE_TYPES = ["FLAT", "WEIGHT_BASED", "PRICE_BASED", "LOCAL_PICKUP"] as const;

export const SHIPPING_RATE_TYPE_LABEL: Record<(typeof SHIPPING_RATE_TYPES)[number], string> = {
  FLAT: "Flat rate",
  WEIGHT_BASED: "By weight",
  PRICE_BASED: "By order total",
  LOCAL_PICKUP: "Local pickup",
};

export const shippingRateSchema = z
  .object({
    id: z.string().min(1).nullable(),
    zoneId: z.string().min(1),
    name: name("rate name"),
    type: z.enum(SHIPPING_RATE_TYPES),
    priceCents: cents,
    /** Grams (by weight) or base-currency cents (by order total). */
    minValue: optionalCents,
    maxValue: optionalCents,
    freeAboveCents: optionalCents,
    isActive: z.boolean(),
  })
  .transform((rate) => {
    const ranged = rate.type === "WEIGHT_BASED" || rate.type === "PRICE_BASED";
    return {
      ...rate,
      minValue: ranged ? rate.minValue : null,
      maxValue: ranged ? rate.maxValue : null,
      freeAboveCents: rate.type === "LOCAL_PICKUP" ? null : rate.freeAboveCents,
    };
  })
  .superRefine((rate, ctx) => {
    if (rate.minValue !== null && rate.maxValue !== null && rate.minValue > rate.maxValue) {
      ctx.addIssue({
        code: "custom",
        path: ["maxValue"],
        message: "The maximum must be at least the minimum.",
      });
    }
  });
export type ShippingRateInput = z.input<typeof shippingRateSchema>;

/** "20%" ↔ 2000 basis points. Accepts up to two decimals: "8.875" is rejected. */
export function parsePercent(text: string): number | null {
  const match = /^\s*(\d{1,3})(?:[.,](\d{1,2}))?\s*%?\s*$/.exec(text);
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return bps <= 10_000 ? bps : null;
}

export function formatPercent(bps: number): string {
  return `${(bps / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
}

export const taxRateSchema = z
  .object({
    id: z.string().min(1).nullable(),
    name: name("name, like “VAT” or “Sales tax”"),
    country: z.string().refine((c) => COUNTRY_SET.has(c), "Choose a country."),
    region: z
      .string()
      .trim()
      .transform((v) => v || null)
      .nullable(),
    rateBps: z.int().min(0).max(10_000, "Enter a rate between 0% and 100%."),
    appliesToShipping: z.boolean(),
    isActive: z.boolean(),
  })
  .superRefine((rate, ctx) => {
    if (rate.region && !isKnownRegion(rate.country, rate.region)) {
      ctx.addIssue({
        code: "custom",
        path: ["region"],
        message: "Choose a region of that country.",
      });
    }
  });
export type TaxRateInput = z.input<typeof taxRateSchema>;

export const OFFLINE_PAYMENT_METHODS = ["CASH_ON_DELIVERY", "BANK_TRANSFER"] as const;

export const paymentMethodSettingSchema = z
  .object({
    method: z.enum(["STRIPE", ...OFFLINE_PAYMENT_METHODS]),
    isEnabled: z.boolean(),
    displayName: name("name shoppers see"),
    instructions: z
      .string()
      .trim()
      .max(2_000, "Keep the instructions under 2,000 characters.")
      .transform((v) => v || null)
      .nullable(),
    minOrderCents: optionalCents,
    maxOrderCents: optionalCents,
    countries: z.array(z.string().refine((c) => COUNTRY_SET.has(c), "Unknown country.")).max(300),
  })
  .superRefine((setting, ctx) => {
    if (
      setting.minOrderCents !== null &&
      setting.maxOrderCents !== null &&
      setting.minOrderCents > setting.maxOrderCents
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["maxOrderCents"],
        message: "The maximum must be at least the minimum.",
      });
    }
    if (setting.method === "BANK_TRANSFER" && setting.isEnabled && !setting.instructions) {
      ctx.addIssue({
        code: "custom",
        path: ["instructions"],
        message: "Add your bank details so customers know where to pay.",
      });
    }
  });
export type PaymentMethodSettingInput = z.input<typeof paymentMethodSettingSchema>;

/** At least one way to pay must stay switched on, or checkout can't take orders. */
export function leavesAPaymentMethod(
  enabled: Record<string, boolean>,
  change: { method: string; isEnabled: boolean },
): boolean {
  return Object.entries({ ...enabled, [change.method]: change.isEnabled }).some(([, on]) => on);
}

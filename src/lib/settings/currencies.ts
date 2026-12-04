/**
 * Extra currencies shoppers can pay in (Admin → Settings → Currencies). The base
 * currency comes from brand.config.ts and isn't stored here.
 */
import { z } from "zod";

import { convertFromBase, ROUNDING_RULES, type RoundingRule } from "@/lib/money/money";

export const ROUNDING_LABELS: Record<RoundingRule, { label: string; help: string }> = {
  none: { label: "Exact", help: "Converted to the cent, e.g. 22.08" },
  whole: { label: "Round up to a whole amount", help: "e.g. 23.00" },
  "x.99": { label: "Round up to .99", help: "e.g. 22.99" },
  "x.95": { label: "Round up to .95", help: "e.g. 22.95" },
};

/** ISO 4217 codes the runtime knows how to format. */
export function isCurrencyCode(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: code });
    return Intl.supportedValuesOf("currency").includes(code);
  } catch {
    return false;
  }
}

/** "EUR" → "Euro" in the admin's language; falls back to the code. */
export function currencyName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "currency" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Every currency code the runtime supports, with names, for the "add" picker. */
export function currencyOptions(locale: string, exclude: Iterable<string> = []) {
  const skip = new Set(exclude);
  return Intl.supportedValuesOf("currency")
    .filter((code) => !skip.has(code))
    .map((code) => ({ code, name: currencyName(code, locale) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

const MAX_RATE = 1_000_000;

export const currencySchema = z.object({
  code: z.string().trim().toUpperCase().refine(isCurrencyCode, "Choose a currency."),
  // Kept as a string: it's stored as a Decimal(18, 8), and floats would add noise.
  exchangeRate: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,8})?$/, "Enter a number like 0.92 (up to 8 decimals).")
    .refine((v) => Number(v) > 0 && Number(v) <= MAX_RATE, "Enter a rate above 0."),
  rounding: z.enum(ROUNDING_RULES),
  isEnabled: z.boolean(),
});

export type CurrencyInput = z.input<typeof currencySchema>;
export type CurrencySetting = z.output<typeof currencySchema>;

/** What a base-currency price becomes in this currency, for the preview. */
export function examplePrice(
  baseCents: number,
  base: string,
  currency: Pick<CurrencySetting, "code" | "exchangeRate" | "rounding">,
): number | null {
  const rate = Number(currency.exchangeRate);
  if (!Number.isFinite(rate) || rate <= 0 || !isCurrencyCode(currency.code)) return null;
  return convertFromBase(baseCents, {
    code: currency.code,
    baseCode: base,
    locale: "en",
    rate,
    rounding: currency.rounding,
  });
}

/**
 * Money helpers. Amounts are always integers in the currency's minor unit
 * ("cents"), never floats. Conversion between currencies happens only here.
 */

export type CurrencyCode = string;

/** Rounding rule applied after converting a base price into another currency. */
export const ROUNDING_RULES = ["none", "whole", "x.99", "x.95"] as const;
export type RoundingRule = (typeof ROUNDING_RULES)[number];

/** Everything needed to show prices in a currency. */
export type CurrencyContext = {
  code: CurrencyCode;
  locale: string;
  /** Units of this currency per 1 unit of the base currency (1 for the base). */
  rate: number;
  rounding: RoundingRule;
  baseCode: CurrencyCode;
};

const minorUnitCache = new Map<string, number>();

/** Number of decimal places a currency uses (USD 2, JPY 0, KWD 3). */
export function minorUnits(currency: CurrencyCode): number {
  let digits = minorUnitCache.get(currency);
  if (digits === undefined) {
    digits =
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2;
    minorUnitCache.set(currency, digits);
  }
  return digits;
}

export function formatMoney(cents: number, currency: CurrencyCode, locale: string): string {
  const digits = minorUnits(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents / 10 ** digits);
}

/** Major units (e.g. "12.50" typed by a user) → minor units. */
export function toMinorUnits(major: number, currency: CurrencyCode): number {
  return Math.round(major * 10 ** minorUnits(currency));
}

export function toMajorUnits(cents: number, currency: CurrencyCode): number {
  return cents / 10 ** minorUnits(currency);
}

function applyRounding(cents: number, currency: CurrencyCode, rule: RoundingRule): number {
  const unit = 10 ** minorUnits(currency); // minor units per whole unit
  if (rule === "none" || cents <= 0) return cents;
  const wholeUp = Math.ceil(cents / unit) * unit;
  if (rule === "whole" || unit === 1) return wholeUp;
  const ending = rule === "x.99" ? unit - unit / 100 : unit - (unit * 5) / 100;
  // Smallest "N.99" (or "N.95") that is >= the converted price.
  const floorWhole = Math.floor(cents / unit) * unit;
  const candidate = floorWhole + ending;
  return candidate >= cents ? candidate : candidate + unit;
}

/** Convert a base-currency amount into `ctx` currency, then apply its rounding rule. */
export function convertFromBase(baseCents: number, ctx: CurrencyContext): number {
  if (ctx.code === ctx.baseCode) return baseCents;
  // Work in minor units to avoid float drift through major units (19.99 × 150).
  const scale = 10 ** (minorUnits(ctx.code) - minorUnits(ctx.baseCode));
  const converted = Math.round(baseCents * ctx.rate * scale);
  return applyRounding(converted, ctx.code, ctx.rounding);
}

/** Convert an amount in `ctx` currency back to base (for filters, analytics). */
export function convertToBase(cents: number, ctx: CurrencyContext): number {
  if (ctx.code === ctx.baseCode) return cents;
  const scale = 10 ** (minorUnits(ctx.baseCode) - minorUnits(ctx.code));
  return Math.round((cents / ctx.rate) * scale);
}

export type ManualPrice = {
  currency: CurrencyCode;
  priceCents: number;
  compareAtPriceCents: number | null;
};

export type PriceSource = {
  priceCents: number;
  compareAtPriceCents: number | null;
  prices?: readonly ManualPrice[];
};

export type ResolvedPrice = {
  priceCents: number;
  /** Only set when it is actually higher than the price (i.e. a real sale). */
  compareAtPriceCents: number | null;
};

/**
 * The price a customer pays for a variant in the given currency: the admin's
 * manual price for that currency if there is one, otherwise the converted base
 * price.
 */
export function resolvePrice(source: PriceSource, ctx: CurrencyContext): ResolvedPrice {
  const manual = source.prices?.find((p) => p.currency === ctx.code);
  const priceCents = manual ? manual.priceCents : convertFromBase(source.priceCents, ctx);
  const rawCompareAt = manual
    ? manual.compareAtPriceCents
    : source.compareAtPriceCents === null
      ? null
      : convertFromBase(source.compareAtPriceCents, ctx);
  return {
    priceCents,
    compareAtPriceCents: rawCompareAt !== null && rawCompareAt > priceCents ? rawCompareAt : null,
  };
}

/** Lowest and highest price across variants, plus the compare-at of the cheapest. */
export function resolvePriceRange(
  sources: readonly PriceSource[],
  ctx: CurrencyContext,
): { min: ResolvedPrice; maxCents: number } | null {
  if (sources.length === 0) return null;
  const resolved = sources.map((s) => resolvePrice(s, ctx));
  const min = resolved.reduce((a, b) => (b.priceCents < a.priceCents ? b : a));
  const maxCents = Math.max(...resolved.map((r) => r.priceCents));
  return { min, maxCents };
}

export function discountPercent(price: ResolvedPrice): number | null {
  if (!price.compareAtPriceCents) return null;
  return Math.round((1 - price.priceCents / price.compareAtPriceCents) * 100);
}

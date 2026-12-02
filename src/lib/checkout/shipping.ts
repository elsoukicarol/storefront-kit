/**
 * Shipping zones and rates. Rates are stored in the base currency and converted
 * (without a rounding rule) into the order currency.
 */
import { convertFromBase, type CurrencyContext } from "@/lib/money/money";

export type ShippingRateType = "FLAT" | "WEIGHT_BASED" | "PRICE_BASED" | "LOCAL_PICKUP";

export type ShippingRateData = {
  id: string;
  name: string;
  type: ShippingRateType;
  /** Base currency. */
  priceCents: number;
  /** Grams for WEIGHT_BASED, base-currency cents for PRICE_BASED. Inclusive. */
  minValue: number | null;
  maxValue: number | null;
  /** Base currency: the rate is free when the discounted subtotal reaches this. */
  freeAboveCents: number | null;
  position: number;
};

export type ShippingZoneData = {
  id: string;
  name: string;
  /** "US" (whole country) or "US-CA" (one region). */
  areas: readonly string[];
  position: number;
  rates: readonly ShippingRateData[];
};

export type ShippingOption = {
  id: string;
  name: string;
  type: ShippingRateType;
  /** Order currency, after any free-shipping threshold. */
  priceCents: number;
  /** True when the threshold made it free (the rate normally costs something). */
  freeByThreshold: boolean;
};

/**
 * The zone that covers an address. A zone that lists the exact region
 * ("US-CA") beats one that lists the whole country ("US"); after that, the
 * zone with the lowest position wins.
 */
export function matchZone(
  zones: readonly ShippingZoneData[],
  country: string,
  region: string | null | undefined,
): ShippingZoneData | null {
  const byPosition = [...zones].sort((a, b) => a.position - b.position);
  if (region) {
    const regional = byPosition.find((z) => z.areas.includes(region));
    if (regional) return regional;
  }
  return byPosition.find((z) => z.areas.includes(country)) ?? null;
}

function inRange(value: number, min: number | null, max: number | null): boolean {
  return (min === null || value >= min) && (max === null || value <= max);
}

/** The rates a cart qualifies for in a zone, in the order the admin arranged them. */
export function shippingOptions(
  zone: ShippingZoneData,
  cart: { weightGrams: number; subtotalBaseCents: number },
  ctx: CurrencyContext,
): ShippingOption[] {
  const plain = { ...ctx, rounding: "none" as const };
  const options: (ShippingOption & { position: number })[] = [];
  for (const rate of zone.rates) {
    if (rate.type === "WEIGHT_BASED" && !inRange(cart.weightGrams, rate.minValue, rate.maxValue)) {
      continue;
    }
    if (
      rate.type === "PRICE_BASED" &&
      !inRange(cart.subtotalBaseCents, rate.minValue, rate.maxValue)
    ) {
      continue;
    }
    const free =
      rate.freeAboveCents !== null &&
      rate.priceCents > 0 &&
      cart.subtotalBaseCents >= rate.freeAboveCents;
    options.push({
      id: rate.id,
      name: rate.name,
      type: rate.type,
      priceCents: free ? 0 : convertFromBase(rate.priceCents, plain),
      freeByThreshold: free,
      position: rate.position,
    });
  }
  options.sort((a, b) => a.position - b.position);
  return options.map((o) => ({
    id: o.id,
    name: o.name,
    type: o.type,
    priceCents: o.priceCents,
    freeByThreshold: o.freeByThreshold,
  }));
}

/**
 * The option to preselect: the shopper's choice if it's still offered, else
 * the first delivery option (pickup is never chosen for them, since it means
 * coming to the shop).
 */
export function defaultShippingOption(
  options: readonly ShippingOption[],
  preferredId: string | null,
): ShippingOption | null {
  return (
    options.find((o) => o.id === preferredId) ??
    options.find((o) => o.type !== "LOCAL_PICKUP") ??
    options[0] ??
    null
  );
}

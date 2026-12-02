/**
 * Tax by destination. A region rate ("US-CA") overrides the country rate; with
 * no matching rate the order is tax-free. Prices are either all tax-inclusive
 * (the tax is a part of the price) or all tax-exclusive (tax is added on top).
 */

export type TaxRateData = {
  name: string;
  country: string;
  /** Null means the whole country. */
  region: string | null;
  /** 2000 = 20%. */
  rateBps: number;
  appliesToShipping: boolean;
};

export function findTaxRate(
  rates: readonly TaxRateData[],
  country: string,
  region: string | null | undefined,
): TaxRateData | null {
  if (region) {
    const regional = rates.find((r) => r.country === country && r.region === region);
    if (regional) return regional;
  }
  return rates.find((r) => r.country === country && r.region === null) ?? null;
}

/**
 * The tax in `amountCents`. Exclusive: the tax to add on top. Inclusive: the
 * part of the amount that is tax (20% VAT on 120.00 is 20.00, not 24.00).
 */
export function taxOn(amountCents: number, rateBps: number, inclusive: boolean): number {
  if (amountCents <= 0 || rateBps <= 0) return 0;
  return inclusive
    ? amountCents - Math.round((amountCents * 10_000) / (10_000 + rateBps))
    : Math.round((amountCents * rateBps) / 10_000);
}

/**
 * The checkout calculation: lines → discounts → shipping → tax → totals.
 * Pure and deterministic. The checkout page shows its result, and placing an
 * order runs it again on the server with fresh data, so what the shopper
 * pays never depends on numbers sent by the browser.
 *
 * All amounts are integers in the order currency unless a name says "base".
 */
import { convertToBase, type CurrencyContext } from "@/lib/money/money";

import { selectDiscounts, type DiscountData, type DiscountType } from "./discounts";
import {
  defaultShippingOption,
  matchZone,
  shippingOptions,
  type ShippingOption,
  type ShippingZoneData,
} from "./shipping";
import { findTaxRate, taxOn, type TaxRateData } from "./tax";

export type QuoteLine = {
  variantId: string;
  productId: string;
  collectionIds: readonly string[];
  quantity: number;
  unitPriceCents: number;
  /** Per unit; 0 when unknown. */
  weightGrams: number;
};

export type QuoteInput = {
  lines: readonly QuoteLine[];
  ctx: CurrencyContext;
  pricesIncludeTax: boolean;
  /** A code that passed the availability checks, or null. */
  code: DiscountData | null;
  /** Shown when the typed code couldn't be used at all (unknown, expired…). */
  codeError: string | null;
  /** The code as typed, echoed back to the form. */
  codeInput: string | null;
  automatic: readonly DiscountData[];
  /** Null until the shopper has entered an address. */
  destination: { country: string; region: string | null } | null;
  zones: readonly ShippingZoneData[];
  taxRates: readonly TaxRateData[];
  selectedShippingRateId: string | null;
};

export type QuoteDiscount = {
  discountId: string;
  code: string | null;
  title: string;
  type: DiscountType;
  /** For free shipping: the shipping cost it saved. */
  amountCents: number;
};

export type QuoteShipping =
  | { status: "needsAddress" }
  | { status: "unavailable" }
  | { status: "ok"; options: ShippingOption[]; selected: ShippingOption };

export type Quote = {
  currency: string;
  lines: {
    variantId: string;
    subtotalCents: number;
    discountCents: number;
    taxCents: number;
    /** Subtotal − discount (+ tax when prices exclude tax). */
    totalCents: number;
  }[];
  subtotalCents: number;
  /** Money off the items. Free shipping shows up as zero shipping instead. */
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  baseTotalCents: number;
  pricesIncludeTax: boolean;
  discounts: QuoteDiscount[];
  code: { input: string | null; applied: boolean; message: string | null };
  shipping: QuoteShipping;
  tax: { name: string; rateBps: number } | null;
  weightGrams: number;
};

export function computeQuote(input: QuoteInput): Quote {
  const { lines, ctx } = input;
  const gross = lines.map((l) => l.unitPriceCents * l.quantity);
  const subtotalCents = gross.reduce((a, b) => a + b, 0);
  const weightGrams = lines.reduce((sum, l) => sum + Math.max(0, l.weightGrams) * l.quantity, 0);

  // 1. Discounts on the items.
  const selection = selectDiscounts({
    lines: lines.map((l, i) => ({
      productId: l.productId,
      collectionIds: l.collectionIds,
      quantity: l.quantity,
      amountCents: gross[i]!,
    })),
    code: input.code,
    automatic: input.automatic,
    ctx,
    subtotalBaseCents: convertToBase(subtotalCents, ctx),
  });
  const lineDiscounts = lines.map((_, i) =>
    Math.min(
      gross[i]!,
      selection.applied.reduce((sum, a) => sum + a.perLine[i]!, 0),
    ),
  );
  const discountCents = lineDiscounts.reduce((a, b) => a + b, 0);
  const net = gross.map((g, i) => g - lineDiscounts[i]!);
  const netSubtotal = subtotalCents - discountCents;

  // 2. Shipping, priced on the discounted subtotal (free-shipping thresholds).
  let shipping: QuoteShipping = { status: "needsAddress" };
  let shippingCents = 0;
  let shippingSaved = 0;
  const freeShipping = selection.applied.find((a) => a.freeShipping);
  if (input.destination) {
    const zone = matchZone(input.zones, input.destination.country, input.destination.region);
    const options = zone
      ? shippingOptions(
          zone,
          { weightGrams, subtotalBaseCents: convertToBase(netSubtotal, ctx) },
          ctx,
        )
      : [];
    if (options.length === 0) {
      shipping = { status: "unavailable" };
    } else {
      const chosen = defaultShippingOption(options, input.selectedShippingRateId)!;
      const selected = freeShipping ? { ...chosen, priceCents: 0 } : chosen;
      shipping = {
        status: "ok",
        options: freeShipping ? options.map((o) => ({ ...o, priceCents: 0 })) : options,
        selected,
      };
      shippingSaved = chosen.priceCents - selected.priceCents;
      shippingCents = selected.priceCents;
    }
  }

  // 3. Tax on each discounted line (and on shipping where the rate says so).
  const rate = input.destination
    ? findTaxRate(input.taxRates, input.destination.country, input.destination.region)
    : null;
  const inclusive = input.pricesIncludeTax;
  const lineTaxes = net.map((amount) => (rate ? taxOn(amount, rate.rateBps, inclusive) : 0));
  const shippingTax =
    rate && rate.appliesToShipping ? taxOn(shippingCents, rate.rateBps, inclusive) : 0;
  const taxCents = lineTaxes.reduce((a, b) => a + b, 0) + shippingTax;

  const totalCents = netSubtotal + shippingCents + (inclusive ? 0 : taxCents);

  // Free shipping is listed with what it saved; other discounts with their share.
  const discounts: QuoteDiscount[] = selection.applied
    .map((a) => ({
      discountId: a.discount.id,
      code: a.discount.method === "CODE" ? a.discount.code : null,
      title: a.discount.title,
      type: a.discount.type,
      amountCents: a.freeShipping ? shippingSaved : a.amountCents,
    }))
    .filter((d, i) => d.amountCents > 0 || selection.applied[i]!.freeShipping);

  return {
    currency: ctx.code,
    lines: lines.map((l, i) => ({
      variantId: l.variantId,
      subtotalCents: gross[i]!,
      discountCents: lineDiscounts[i]!,
      taxCents: lineTaxes[i]!,
      totalCents: net[i]! + (inclusive ? 0 : lineTaxes[i]!),
    })),
    subtotalCents,
    discountCents,
    shippingCents,
    taxCents,
    totalCents,
    baseTotalCents: convertToBase(totalCents, ctx),
    pricesIncludeTax: inclusive,
    discounts,
    code: {
      input: input.codeInput,
      applied: selection.codeApplied,
      message: input.codeError ?? selection.codeMessage,
    },
    shipping,
    tax: rate ? { name: rate.name, rateBps: rate.rateBps } : null,
    weightGrams,
  };
}

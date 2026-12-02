import "server-only";

import type { CartLine } from "@/lib/cart/cart";
import { computeQuote, type Quote } from "@/lib/checkout/quote";
import type { CurrencyContext } from "@/lib/money/money";
import { buildCartView, type CartView } from "@/server/cart/cart";
import { getBrand } from "@/server/settings/brand";

import {
  getAutomaticDiscounts,
  getCheckoutSettings,
  getPaymentMethods,
  getShippingZones,
  getTaxRates,
  resolveDiscountCode,
  toQuoteLines,
  type PaymentMethodOption,
} from "./data";

export type CheckoutQuote = {
  cart: CartView;
  quote: Quote;
  paymentMethods: PaymentMethodOption[];
  /** True when every line can be bought as-is (nothing sold out, unavailable or reduced). */
  cartIsReady: boolean;
};

export type QuoteParams = {
  lines: readonly CartLine[];
  ctx: CurrencyContext;
  email: string | null;
  userId: string | null;
  destination: { country: string; region: string | null } | null;
  shippingRateId: string | null;
  discountCode: string | null;
};

/**
 * Price the cart as it is right now, with the shopper's address, shipping
 * choice and code. Used by the live checkout summary and, again, when the
 * order is placed.
 */
export async function quoteCheckout(params: QuoteParams): Promise<CheckoutQuote> {
  const who = { email: params.email, userId: params.userId };
  const [{ view }, brand, settings, zones, taxRates, automatic, code] = await Promise.all([
    buildCartView(params.lines, params.ctx),
    getBrand(),
    getCheckoutSettings(),
    getShippingZones(),
    getTaxRates(),
    getAutomaticDiscounts(who),
    resolveDiscountCode(params.discountCode, who),
  ]);

  // Codes can be turned off store-wide; automatic discounts still apply.
  const codesEnabled = brand.features.coupons;
  const codeDiscount = codesEnabled ? code.discount : null;
  const codeError = !params.discountCode
    ? null
    : codesEnabled
      ? code.error
      : "Discount codes aren't available right now.";

  const buyable = view.lines.filter((l) => l.issue !== "unavailable" && l.issue !== "soldOut");
  const needCollections = [codeDiscount, ...automatic].some((d) => d?.target === "COLLECTIONS");
  const lines = await toQuoteLines(buyable, { needCollections });

  const quote = computeQuote({
    lines,
    ctx: params.ctx,
    pricesIncludeTax: settings.pricesIncludeTax,
    code: codeDiscount,
    codeError,
    codeInput: params.discountCode,
    automatic,
    destination: params.destination,
    zones,
    taxRates,
    selectedShippingRateId: params.shippingRateId,
  });

  const paymentMethods = await getPaymentMethods({
    country: params.destination?.country ?? null,
    baseTotalCents: params.destination ? quote.baseTotalCents : null,
  });

  return {
    cart: view,
    quote,
    paymentMethods,
    cartIsReady: view.lines.length > 0 && view.lines.every((l) => l.issue === null),
  };
}

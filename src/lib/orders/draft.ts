/**
 * Manual ("draft") orders: staff build an order for a phone or social-media
 * sale, then either send the customer a payment link or record a payment
 * taken some other way. Totals come from the same checkout calculation as
 * the storefront, so tax and shipping work identically. Pure.
 */
import { z } from "zod";

import { checkoutAddressSchema, emailSchema } from "@/lib/account/schemas";
import type { DiscountData } from "@/lib/checkout/discounts";
import type { QuoteInput, QuoteLine } from "@/lib/checkout/quote";
import type { ShippingZoneData } from "@/lib/checkout/shipping";
import type { TaxRateData } from "@/lib/checkout/tax";
import type { CurrencyContext } from "@/lib/money/money";

export const MAX_DRAFT_LINES = 100;

export const draftShippingSchema = z.discriminatedUnion("kind", [
  /** One of the store's rates for the address. */
  z.object({ kind: z.literal("rate"), rateId: z.string().max(64) }), // "" until one is picked
  /** A price agreed with the customer. */
  z.object({
    kind: z.literal("custom"),
    name: z.string().trim().min(1, "Name the shipping method.").max(80),
    amountCents: z.int().min(0).max(100_000_000),
  }),
  /** Nothing to ship (picked up, hand delivered). */
  z.object({ kind: z.literal("none") }),
]);
export type DraftShipping = z.output<typeof draftShippingSchema>;

export const draftOrderSchema = z.object({
  /** Set when editing an existing draft. */
  orderId: z.string().min(1).nullable(),
  customerId: z.string().min(1).nullable(),
  email: emailSchema,
  lines: z
    .array(z.object({ variantId: z.string().min(1), quantity: z.int().min(1).max(9_999) }))
    .min(1, "Add at least one product.")
    .max(MAX_DRAFT_LINES, `An order can have up to ${MAX_DRAFT_LINES} lines.`),
  shippingAddress: checkoutAddressSchema,
  shipping: draftShippingSchema,
  /** A fixed amount off the items, in the base currency. */
  discountCents: z.int().min(0).max(100_000_000),
  discountReason: z
    .string()
    .trim()
    .max(80)
    .transform((v) => v || null)
    .nullable(),
  /** Shown to the customer on the order, like a checkout note. */
  customerNote: z
    .string()
    .trim()
    .max(1_000)
    .transform((v) => v || null)
    .nullable(),
});
export type DraftOrderInput = z.input<typeof draftOrderSchema>;
export type DraftOrderData = z.output<typeof draftOrderSchema>;

/**
 * What pricing needs: the lines, shipping choice and discount, plus only the
 * destination of the address (the editor previews totals before the rest of
 * the address is filled in).
 */
export const draftPreviewSchema = draftOrderSchema
  .pick({ lines: true, shipping: true, discountCents: true, discountReason: true })
  .extend({
    shippingAddress: z.object({
      country: z.string().length(2),
      region: z
        .string()
        .nullable()
        .transform((v) => v || null),
    }),
  });
export type PriceableDraft = z.output<typeof draftPreviewSchema>;

/** Ids used for the synthetic zone/rate/discount; never stored as references. */
export const MANUAL_ID = "manual";

/**
 * The checkout calculation's input for a draft. A custom price or "no
 * shipping" becomes a one-rate zone for the address, and a manual discount a
 * one-off automatic discount, so tax on them is worked out exactly as at checkout.
 */
export function draftQuoteInput({
  lines,
  ctx,
  pricesIncludeTax,
  destination,
  zones,
  taxRates,
  shipping,
  discountCents,
  discountReason,
}: {
  lines: readonly QuoteLine[];
  ctx: CurrencyContext;
  pricesIncludeTax: boolean;
  destination: { country: string; region: string | null };
  zones: readonly ShippingZoneData[];
  taxRates: readonly TaxRateData[];
  shipping: DraftShipping;
  discountCents: number;
  discountReason: string | null;
}): QuoteInput {
  const manualZone = (name: string, priceCents: number): ShippingZoneData => ({
    id: MANUAL_ID,
    name: "Manual",
    areas: [destination.country, ...(destination.region ? [destination.region] : [])],
    position: 0,
    rates: [
      {
        id: MANUAL_ID,
        name,
        type: "FLAT",
        priceCents,
        minValue: null,
        maxValue: null,
        freeAboveCents: null,
        position: 0,
      },
    ],
  });

  const automatic: DiscountData[] =
    discountCents > 0
      ? [
          {
            id: MANUAL_ID,
            title: discountReason ?? "Manual discount",
            method: "AUTOMATIC",
            code: null,
            type: "FIXED_AMOUNT",
            value: discountCents,
            target: "ALL",
            productIds: [],
            collectionIds: [],
            minSubtotalCents: null,
            usageLimit: null,
            usageCount: 0,
            perCustomerLimit: null,
            buyQuantity: null,
            getQuantity: null,
            getDiscountBps: null,
            combinesWithOthers: true,
            startsAt: new Date(0),
            endsAt: null,
            isActive: true,
          },
        ]
      : [];

  return {
    lines,
    ctx,
    pricesIncludeTax,
    code: null,
    codeError: null,
    codeInput: null,
    automatic,
    destination,
    zones:
      shipping.kind === "rate"
        ? zones
        : [
            manualZone(
              shipping.kind === "custom" ? shipping.name : "No shipping",
              shipping.kind === "custom" ? shipping.amountCents : 0,
            ),
          ],
    taxRates,
    selectedShippingRateId: shipping.kind === "rate" ? shipping.rateId : MANUAL_ID,
  };
}

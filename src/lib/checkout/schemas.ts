/**
 * What the checkout form sends. Only choices and contact details come from the
 * browser; every amount is recomputed on the server.
 */
import { z } from "zod";

import { checkoutAddressSchema, emailSchema } from "@/lib/account/schemas";

export const CHECKOUT_PAYMENT_METHODS = ["STRIPE", "CASH_ON_DELIVERY", "BANK_TRANSFER"] as const;
export type CheckoutPaymentMethod = (typeof CHECKOUT_PAYMENT_METHODS)[number];

const discountCode = z
  .string()
  .trim()
  .max(50)
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const optionalId = z
  .string()
  .max(64)
  .nullable()
  .optional()
  .transform((v) => v || null);

/** Recalculate the summary while the shopper fills in the form. Lenient by design. */
/** Random id a guest's browser keeps for its checkout ("gc_" + 22 url-safe characters). */
export const GUEST_CHECKOUT_ID = /^gc_[\w-]{20,40}$/;

export const quoteRequestSchema = z.object({
  guestLines: z.unknown(),
  email: z.string().max(254).optional(),
  destination: z
    .object({
      country: z.string().length(2),
      region: z.string().max(10).nullable().optional(),
    })
    .nullable()
    .optional(),
  shippingRateId: optionalId,
  discountCode,
  /** Guests: this browser's checkout id, for abandoned-checkout tracking. Bad values are ignored. */
  checkoutId: z
    .string()
    .optional()
    .catch(undefined)
    .transform((id) => (id && GUEST_CHECKOUT_ID.test(id) ? id : undefined)),
});
export type QuoteRequest = z.input<typeof quoteRequestSchema>;

export const placeOrderSchema = z
  .object({
    guestLines: z.unknown(),
    email: emailSchema,
    shippingAddress: checkoutAddressSchema,
    billingSameAsShipping: z.boolean(),
    billingAddress: checkoutAddressSchema.nullable().optional(),
    shippingRateId: z.string().min(1, "Choose a shipping method.").max(64),
    paymentMethod: z.enum(CHECKOUT_PAYMENT_METHODS, "Choose a payment method."),
    discountCode,
    customerNote: z
      .string()
      .trim()
      .max(500, "Keep the note under 500 characters.")
      .optional()
      .transform((v) => v || null),
    saveAddress: z.boolean().optional().default(false),
    marketingConsent: z.boolean().optional().default(false),
    /** The total the shopper saw. If the server's differs, they review it first. */
    expectedTotalCents: z.number().int().min(0),
  })
  .superRefine((d, ctx) => {
    if (!d.billingSameAsShipping && !d.billingAddress) {
      ctx.addIssue({
        code: "custom",
        path: ["billingAddress"],
        message: "Enter a billing address.",
      });
    }
  });
export type PlaceOrderInput = z.input<typeof placeOrderSchema>;
export type PlaceOrderData = z.output<typeof placeOrderSchema>;

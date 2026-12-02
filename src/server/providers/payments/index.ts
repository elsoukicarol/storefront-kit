import "server-only";

import { env, paymentProviderId } from "@/server/env";

import { createStripeProvider } from "./stripe";
import { createTestProvider } from "./test";
import type { PaymentProvider } from "./types";

export type { CheckoutSessionInput, PaymentEvent, PaymentProvider, RefundResult } from "./types";
export { WebhookSignatureError } from "./types";

let cachedProvider: PaymentProvider | undefined;
let cachedStripe: ReturnType<typeof createStripeProvider> | undefined;

/** The configured provider (PAYMENT_PROVIDER, or Stripe when a key is set). */
export function paymentProvider(): PaymentProvider {
  cachedProvider ??=
    paymentProviderId() === "stripe"
      ? stripeProvider()
      : createTestProvider(env().NEXT_PUBLIC_SITE_URL);
  return cachedProvider;
}

/**
 * The provider that created an order's session (it may differ from today's
 * setting if the store switched from test payments to Stripe).
 */
export function providerFor(id: string | null): PaymentProvider {
  if (id === "test") return createTestProvider(env().NEXT_PUBLIC_SITE_URL);
  if (id === "stripe") return stripeProvider();
  return paymentProvider();
}

/** The Stripe adapter, for the webhook route. Throws when Stripe isn't configured. */
export function stripeProvider() {
  const key = env().STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set.");
  cachedStripe ??= createStripeProvider(key);
  return cachedStripe;
}

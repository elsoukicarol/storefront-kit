import "server-only";

import Stripe from "stripe";

import { WebhookSignatureError, type PaymentEvent, type PaymentProvider } from "./types";

/**
 * Stripe Checkout (hosted page). Payment methods (cards, wallets, PayPal,
 * Klarna…) are switched on in the Stripe dashboard; nothing here lists them.
 */
export function createStripeProvider(secretKey: string): PaymentProvider & {
  parseWebhook(rawBody: string, signature: string | null, secret: string): PaymentEvent;
} {
  const stripe = new Stripe(secretKey, {
    appInfo: { name: "storefront-kit" },
    maxNetworkRetries: 2,
  });

  return {
    id: "stripe",

    async createCheckoutSession(input) {
      const currency = input.currency.toLowerCase();
      const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = input.lineItems.map(
        (item) => ({
          quantity: item.quantity,
          price_data: {
            currency,
            unit_amount: item.unitAmountCents,
            product_data: {
              name: item.name,
              // Stripe fetches images itself: only public, non-SVG URLs work.
              ...(item.imageUrl && isPublicImage(item.imageUrl) ? { images: [item.imageUrl] } : {}),
            },
          },
        }),
      );
      if (input.taxCents > 0) {
        lineItems.push({
          quantity: 1,
          price_data: { currency, unit_amount: input.taxCents, product_data: { name: "Tax" } },
        });
      }

      // A one-off coupon carries our already-calculated discount, so Stripe's
      // total matches ours to the cent.
      let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
      if (input.discount && input.discount.amountCents > 0) {
        const coupon = await stripe.coupons.create(
          {
            amount_off: input.discount.amountCents,
            currency,
            duration: "once",
            max_redemptions: 1,
            name: input.discount.name.slice(0, 40),
            metadata: { orderId: input.orderId },
          },
          { idempotencyKey: `coupon-${input.orderId}` },
        );
        discounts = [{ coupon: coupon.id }];
      }

      const metadata = { orderId: input.orderId, orderNumber: String(input.orderNumber) };
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          client_reference_id: input.orderId,
          customer_email: input.email,
          line_items: lineItems,
          discounts,
          shipping_options: input.shipping
            ? [
                {
                  shipping_rate_data: {
                    type: "fixed_amount",
                    display_name: input.shipping.name,
                    fixed_amount: { amount: input.shipping.amountCents, currency },
                  },
                },
              ]
            : undefined,
          expires_at: Math.floor(input.expiresAt.getTime() / 1000),
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          locale: "auto",
          metadata,
          payment_intent_data: { metadata },
        },
        { idempotencyKey: `checkout-${input.orderId}` },
      );
      if (!session.url) throw new Error("Stripe did not return a checkout URL.");
      return { id: session.id, url: session.url };
    },

    async expireCheckoutSession(sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.status === "complete") return "completed";
      if (session.status === "open") await stripe.checkout.sessions.expire(sessionId);
      return "expired";
    },

    async refund({ paymentIntentId, amountCents, refundId, orderId }) {
      const refund = await stripe.refunds.create(
        {
          payment_intent: paymentIntentId,
          amount: amountCents,
          metadata: { orderId, refundId },
        },
        { idempotencyKey: `refund-${refundId}` },
      );
      const status =
        refund.status === "succeeded"
          ? "succeeded"
          : refund.status === "failed" || refund.status === "canceled"
            ? "failed"
            : "pending";
      return { id: refund.id, status };
    },

    parseWebhook(rawBody, signature, secret) {
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(rawBody, signature ?? "", secret);
      } catch (error) {
        throw new WebhookSignatureError(error instanceof Error ? error.message : undefined);
      }
      return toPaymentEvent(event);
    },
  };
}

function isPublicImage(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      !/^(localhost|127\.|10\.|192\.168\.)/.test(parsed.hostname) &&
      !/\.svg$/i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

function idOf(value: string | { id: string } | null): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

/** Map the Stripe events we subscribe to onto provider-neutral events. */
export function toPaymentEvent(event: Stripe.Event): PaymentEvent {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      return {
        kind:
          event.type === "checkout.session.completed"
            ? "checkout.completed"
            : "checkout.asyncSucceeded",
        eventId: event.id,
        sessionId: session.id,
        paymentIntentId: idOf(session.payment_intent),
        paid: session.payment_status === "paid" || session.payment_status === "no_payment_required",
        amountTotalCents: session.amount_total,
        currency: session.currency?.toUpperCase() ?? null,
      };
    }
    case "checkout.session.async_payment_failed":
      return { kind: "checkout.asyncFailed", eventId: event.id, sessionId: event.data.object.id };
    case "checkout.session.expired":
      return { kind: "checkout.expired", eventId: event.id, sessionId: event.data.object.id };
    case "charge.refunded": {
      const charge = event.data.object;
      const paymentIntentId = idOf(charge.payment_intent);
      if (!paymentIntentId) return { kind: "ignored", eventId: event.id, type: event.type };
      return {
        kind: "charge.refunded",
        eventId: event.id,
        paymentIntentId,
        amountRefundedCents: charge.amount_refunded,
      };
    }
    default:
      return { kind: "ignored", eventId: event.id, type: event.type };
  }
}

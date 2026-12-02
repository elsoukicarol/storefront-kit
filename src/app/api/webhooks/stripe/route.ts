import { env } from "@/server/env";
import { handlePaymentEvent } from "@/server/orders/lifecycle";
import { stripeProvider, WebhookSignatureError } from "@/server/providers/payments";

/**
 * Stripe webhook: the only thing that marks online orders paid.
 *
 * Subscribe to: checkout.session.completed, checkout.session.async_payment_succeeded,
 * checkout.session.async_payment_failed, checkout.session.expired, charge.refunded.
 * Local testing: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`.
 */
export async function POST(request: Request) {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!secret || !env().STRIPE_SECRET_KEY) {
    return Response.json({ error: "Stripe webhooks are not configured." }, { status: 503 });
  }

  // The signature covers the exact bytes Stripe sent, so read the raw body.
  const body = await request.text();
  let event;
  try {
    event = stripeProvider().parseWebhook(body, request.headers.get("stripe-signature"), secret);
  } catch (error) {
    if (error instanceof WebhookSignatureError) {
      return Response.json({ error: "Invalid signature." }, { status: 400 });
    }
    throw error;
  }

  try {
    const result = await handlePaymentEvent(event);
    return Response.json({ received: true, duplicate: result === "duplicate" });
  } catch (error) {
    // A 5xx makes Stripe retry later; the event id makes the retry safe.
    console.error(`[webhook] failed to process ${event.eventId}`, error);
    return Response.json({ error: "Processing failed." }, { status: 500 });
  }
}

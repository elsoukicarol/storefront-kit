import Stripe from "stripe";
import { describe, expect, it } from "vitest";

import { createStripeProvider } from "./stripe";
import { WebhookSignatureError } from "./types";

// No network: only signature checking and event mapping, which are local.
const provider = createStripeProvider("sk_test_unit_tests_only");
const stripe = new Stripe("sk_test_unit_tests_only");
const secret = "whsec_unit_tests_only";

function signed(event: object) {
  const payload = JSON.stringify(event);
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return { payload, header };
}

function sessionEvent(type: string, session: object) {
  return {
    id: `evt_${type}`,
    object: "event",
    type,
    data: { object: { object: "checkout.session", ...session } },
  };
}

describe("Stripe webhooks", () => {
  it("maps a paid checkout session", () => {
    const { payload, header } = signed(
      sessionEvent("checkout.session.completed", {
        id: "cs_1",
        payment_intent: "pi_1",
        payment_status: "paid",
        amount_total: 8044,
        currency: "usd",
      }),
    );
    expect(provider.parseWebhook(payload, header, secret)).toEqual({
      kind: "checkout.completed",
      eventId: "evt_checkout.session.completed",
      sessionId: "cs_1",
      paymentIntentId: "pi_1",
      paid: true,
      amountTotalCents: 8044,
      currency: "USD",
    });
  });

  it("treats delayed payment methods as not paid yet", () => {
    const { payload, header } = signed(
      sessionEvent("checkout.session.completed", {
        id: "cs_2",
        payment_intent: { id: "pi_2" },
        payment_status: "unpaid",
        amount_total: 100,
        currency: "eur",
      }),
    );
    expect(provider.parseWebhook(payload, header, secret)).toMatchObject({
      kind: "checkout.completed",
      paid: false,
      paymentIntentId: "pi_2",
    });
  });

  it("maps expiry, refunds and ignores everything else", () => {
    const expired = signed(sessionEvent("checkout.session.expired", { id: "cs_3" }));
    expect(provider.parseWebhook(expired.payload, expired.header, secret)).toEqual({
      kind: "checkout.expired",
      eventId: "evt_checkout.session.expired",
      sessionId: "cs_3",
    });

    const refund = signed({
      id: "evt_refund",
      object: "event",
      type: "charge.refunded",
      data: { object: { object: "charge", payment_intent: "pi_1", amount_refunded: 500 } },
    });
    expect(provider.parseWebhook(refund.payload, refund.header, secret)).toEqual({
      kind: "charge.refunded",
      eventId: "evt_refund",
      paymentIntentId: "pi_1",
      amountRefundedCents: 500,
    });

    const other = signed({ id: "evt_x", object: "event", type: "customer.created", data: {} });
    expect(provider.parseWebhook(other.payload, other.header, secret)).toEqual({
      kind: "ignored",
      eventId: "evt_x",
      type: "customer.created",
    });
  });

  it("rejects bad signatures and tampered payloads", () => {
    const { payload, header } = signed(sessionEvent("checkout.session.completed", { id: "cs_1" }));
    expect(() => provider.parseWebhook(payload, header, "whsec_wrong")).toThrow(
      WebhookSignatureError,
    );
    expect(() => provider.parseWebhook(payload.replace("cs_1", "cs_9"), header, secret)).toThrow(
      WebhookSignatureError,
    );
    expect(() => provider.parseWebhook(payload, null, secret)).toThrow(WebhookSignatureError);
  });
});

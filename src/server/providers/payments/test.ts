import "server-only";

import { randomBytes } from "node:crypto";

import { db } from "@/server/db";

import type { PaymentProvider } from "./types";

/**
 * A stand-in for Stripe that needs no account: "checkout" is a page in this app
 * (/checkout/test-payment) with Pay / Decline / Cancel buttons, which produce the
 * same events a real webhook would. Used for local development, CI and demo
 * stores. Production refuses it unless ALLOW_TEST_PAYMENTS=true (see env.ts).
 */
export function createTestProvider(siteUrl: string): PaymentProvider {
  return {
    id: "test",

    async createCheckoutSession() {
      const id = `test_cs_${randomBytes(18).toString("base64url")}`;
      return { id, url: new URL(`/checkout/test-payment/${id}`, siteUrl).toString() };
    },

    async expireCheckoutSession(sessionId) {
      const order = await db.order.findUnique({
        where: { stripeCheckoutSessionId: sessionId },
        select: { paymentStatus: true },
      });
      return order && order.paymentStatus !== "UNPAID" && order.paymentStatus !== "FAILED"
        ? "completed"
        : "expired";
    },

    async refund({ paymentIntentId }) {
      if (!paymentIntentId.startsWith("test_pi_")) {
        throw new Error("The test provider can only refund test payments.");
      }
      return { id: `test_re_${randomBytes(12).toString("base64url")}`, status: "succeeded" };
    },
  };
}

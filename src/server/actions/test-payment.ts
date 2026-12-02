"use server";

import { randomBytes } from "node:crypto";

import { redirect } from "next/navigation";

import { db } from "@/server/db";
import { env } from "@/server/env";
import { handlePaymentEvent } from "@/server/orders/lifecycle";

export type TestPaymentResult = { message: string } | undefined;

/**
 * The buttons on the test payment page. They produce exactly the events a
 * Stripe webhook would, so the rest of the app can't tell the difference.
 * Only works for sessions the test provider created, and never in production
 * unless ALLOW_TEST_PAYMENTS=true.
 */
export async function testPaymentAction(
  sessionId: string,
  outcome: "pay" | "decline" | "cancel",
): Promise<TestPaymentResult> {
  const e = env();
  if (e.NODE_ENV === "production" && e.ALLOW_TEST_PAYMENTS !== "true") {
    return { message: "Test payments are disabled." };
  }
  if (typeof sessionId !== "string" || !sessionId.startsWith("test_cs_")) {
    return { message: "Unknown payment session." };
  }
  const order = await db.order.findUnique({
    where: { stripeCheckoutSessionId: sessionId },
    select: {
      paymentProvider: true,
      accessToken: true,
      status: true,
      paymentStatus: true,
      totalCents: true,
      currency: true,
      reservationExpiresAt: true,
      source: true,
    },
  });
  if (!order || order.paymentProvider !== "test" || !order.accessToken) {
    return { message: "Unknown payment session." };
  }
  if (order.status !== "PENDING" || order.paymentStatus !== "UNPAID") {
    redirect(`/order/${order.accessToken}?from=checkout`);
  }
  if (order.reservationExpiresAt && order.reservationExpiresAt < new Date()) {
    return { message: "This payment session has expired." };
  }

  switch (outcome) {
    case "decline":
      // Like Stripe Checkout: a declined card just shows an error; the shopper can retry.
      return { message: "Your card was declined (test). Try again or cancel." };
    case "cancel":
      // A payment link from the admin stays open; a storefront checkout is abandoned.
      redirect(
        order.source === "ADMIN"
          ? `/order/${order.accessToken}`
          : `/checkout?cancelled=${order.accessToken}`,
      );
    case "pay":
      await handlePaymentEvent({
        kind: "checkout.completed",
        eventId: `test_evt_${randomBytes(12).toString("base64url")}`,
        sessionId,
        paymentIntentId: `test_pi_${randomBytes(12).toString("base64url")}`,
        paid: true,
        amountTotalCents: order.totalCents,
        currency: order.currency,
      });
      redirect(`/order/${order.accessToken}?from=checkout`);
  }
}

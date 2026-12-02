import "server-only";

import { after } from "next/server";

import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { markCheckoutsConverted } from "@/server/marketing/abandoned";
import { providerFor, type PaymentEvent } from "@/server/providers/payments";

import { sendNewOrderEmails } from "./emails";
import { returnToStock } from "./stock";

type Tx = Prisma.TransactionClient;

// ───────────────────────── Cancelling unpaid orders ─────────────────────────

/**
 * Cancel an order that was never paid: put its stock back, give back any
 * discount uses, and record why. Safe to call twice or concurrently; only the
 * first call does anything. Returns whether this call cancelled it.
 */
export async function releaseUnpaidOrder(
  orderId: string,
  reason: "CHECKOUT_EXPIRED" | "ORDER_CANCELLED",
  message: string,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: "PENDING", paymentStatus: { in: ["UNPAID", "FAILED"] } },
      data: { status: "CANCELLED", cancelledAt: now, reservationExpiresAt: null },
    });
    if (claimed.count === 0) return false;

    await returnToStock(tx, orderId, "all", reason);
    await releaseDiscounts(tx, orderId);
    await tx.orderEvent.create({ data: { orderId, type: "CANCELLED", message } });
    return true;
  });
}

async function releaseDiscounts(tx: Tx, orderId: string) {
  const redemptions = await tx.discountRedemption.findMany({
    where: { orderId },
    select: { discountId: true },
  });
  for (const { discountId } of redemptions) {
    await tx.$executeRaw`
      UPDATE "Discount" SET "usageCount" = GREATEST("usageCount" - 1, 0) WHERE id = ${discountId}`;
  }
  await tx.discountRedemption.deleteMany({ where: { orderId } });
}

/**
 * Cancel unpaid online orders whose reservation ran out, so their stock goes
 * back on sale. Stripe also tells us via `checkout.session.expired`; this is
 * the safety net (and the only mechanism for the test provider). Runs before
 * each new order and from /api/cron/release-reservations.
 */
export async function releaseExpiredReservations(limit = 50): Promise<number> {
  const expired = await db.order.findMany({
    where: { status: "PENDING", paymentStatus: "UNPAID", reservationExpiresAt: { lt: new Date() } },
    select: { id: true, stripeCheckoutSessionId: true, paymentProvider: true },
    orderBy: { reservationExpiresAt: "asc" },
    take: limit,
  });
  let released = 0;
  for (const order of expired) {
    if (order.stripeCheckoutSessionId) {
      try {
        const state = await providerFor(order.paymentProvider).expireCheckoutSession(
          order.stripeCheckoutSessionId,
        );
        if (state === "completed") continue; // paid; the webhook will (or did) mark it
      } catch (error) {
        // Sessions can't be paid after `expires_at`, which is before our deadline.
        console.warn(`[orders] could not expire session for order ${order.id}`, error);
      }
    }
    if (
      await releaseUnpaidOrder(
        order.id,
        "CHECKOUT_EXPIRED",
        "Payment wasn't completed in time, so the order was cancelled and its items restocked.",
      )
    ) {
      released++;
    }
  }
  return released;
}

// ───────────────────────── Payments ─────────────────────────

/**
 * Apply a payment event (Stripe webhook or the test provider). Idempotent: each
 * event id is recorded in the same transaction as its effect, so a redelivered
 * event is a no-op. Webhooks are the only thing that marks an order paid.
 */
export async function handlePaymentEvent(event: PaymentEvent): Promise<"processed" | "duplicate"> {
  if (event.kind === "ignored") return "processed";

  let paidOrderId: string | null = null;
  try {
    await db.$transaction(async (tx) => {
      await tx.processedWebhookEvent.create({ data: { id: event.eventId, type: event.kind } });
      paidOrderId = await applyPaymentEvent(tx, event);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return "duplicate";
    }
    throw error;
  }

  if (event.kind === "checkout.asyncFailed" || event.kind === "checkout.expired") {
    const order = await db.order.findUnique({
      where: { stripeCheckoutSessionId: event.sessionId },
      select: { id: true },
    });
    if (order) {
      await releaseUnpaidOrder(
        order.id,
        event.kind === "checkout.expired" ? "CHECKOUT_EXPIRED" : "ORDER_CANCELLED",
        event.kind === "checkout.expired"
          ? "The checkout session expired before payment, so the order was cancelled and its items restocked."
          : "The payment failed, so the order was cancelled and its items restocked.",
      );
    }
  }

  if (paidOrderId) {
    const orderId: string = paidOrderId;
    after(() => sendNewOrderEmails(orderId));
  }
  return "processed";
}

/** Returns the order id when the order was just placed (so emails should go out). */
async function applyPaymentEvent(tx: Tx, event: PaymentEvent): Promise<string | null> {
  switch (event.kind) {
    case "checkout.completed":
    case "checkout.asyncSucceeded": {
      const order = await tx.order.findUnique({
        where: { stripeCheckoutSessionId: event.sessionId },
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          totalCents: true,
          currency: true,
        },
      });
      if (!order) {
        console.warn(`[payments] no order for session ${event.sessionId}`);
        return null;
      }
      // Confirmation emails go out once, when the order is first placed.
      const firstNotice = order.paymentStatus === "UNPAID" && order.status !== "CANCELLED";

      if (event.paid) {
        await markPaid(tx, order, event);
      } else if (order.paymentStatus === "UNPAID") {
        // Bank debits etc.: the order is placed, money arrives later.
        await tx.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: "AWAITING",
            reservationExpiresAt: null,
            stripePaymentIntentId: event.paymentIntentId,
          },
        });
        await tx.orderEvent.create({
          data: {
            orderId: order.id,
            type: "PAYMENT_PROCESSING",
            message: "Payment submitted; waiting for it to clear.",
          },
        });
      }
      return firstNotice ? order.id : null;
    }
    case "checkout.asyncFailed": {
      const order = await tx.order.findUnique({
        where: { stripeCheckoutSessionId: event.sessionId },
        select: { id: true },
      });
      if (order) {
        await tx.order.updateMany({
          where: { id: order.id, paymentStatus: { in: ["UNPAID", "AWAITING"] } },
          data: { paymentStatus: "FAILED" },
        });
        await tx.orderEvent.create({
          data: { orderId: order.id, type: "PAYMENT_FAILED", message: "The payment failed." },
        });
      }
      return null;
    }
    case "checkout.expired":
      return null; // handled after the transaction (releaseUnpaidOrder has its own)
    case "ignored":
      return null;
    case "charge.refunded": {
      const order = await tx.order.findUnique({
        where: { stripePaymentIntentId: event.paymentIntentId },
        select: { id: true, totalCents: true, refundedCents: true, paymentStatus: true },
      });
      if (!order) return null;
      // Lock the order so a refund being recorded from the admin can't interleave.
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
      // Refunds made from the admin are already (or about to be) counted;
      // only money refunded elsewhere (the Stripe dashboard) is new.
      const ours = await tx.refund.aggregate({
        where: { orderId: order.id, status: { in: ["PENDING", "SUCCEEDED"] } },
        _sum: { amountCents: true },
      });
      const known = Math.max(order.refundedCents, ours._sum.amountCents ?? 0);
      if (event.amountRefundedCents <= known) return null;
      const refunded = Math.min(event.amountRefundedCents, order.totalCents);
      await tx.order.update({
        where: { id: order.id },
        data: {
          refundedCents: refunded,
          paymentStatus: refunded >= order.totalCents ? "REFUNDED" : "PARTIALLY_REFUNDED",
        },
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: "REFUNDED",
          message:
            "A refund made outside the store (in the payment provider's dashboard) was recorded. Stock was not changed.",
          data: { refundedCents: refunded },
        },
      });
      return null;
    }
  }
}

async function markPaid(
  tx: Tx,
  order: { id: string; status: string; totalCents: number; currency: string },
  payment: {
    paymentIntentId: string | null;
    amountTotalCents: number | null;
    currency: string | null;
  },
) {
  const now = new Date();
  const updated = await tx.order.updateMany({
    where: { id: order.id, paymentStatus: { in: ["UNPAID", "AWAITING", "FAILED"] } },
    data: {
      paymentStatus: "PAID",
      paidAt: now,
      reservationExpiresAt: null,
      stripePaymentIntentId: payment.paymentIntentId,
      ...(order.status === "PENDING" ? { status: "PAID" as const } : {}),
    },
  });
  if (updated.count === 0) return; // already paid

  await tx.orderEvent.create({
    data: { orderId: order.id, type: "PAID", message: "Payment received." },
  });

  if (
    payment.amountTotalCents !== null &&
    (payment.amountTotalCents !== order.totalCents ||
      (payment.currency !== null && payment.currency !== order.currency))
  ) {
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        type: "AMOUNT_MISMATCH",
        message: `Paid ${payment.amountTotalCents} ${payment.currency ?? ""} but the order total is ${order.totalCents} ${order.currency}. Check this order.`,
      },
    });
  }

  if (order.status === "CANCELLED") {
    // The reservation ran out and the stock went back on sale before the money
    // arrived. Someone needs to decide: re-reserve and ship, or refund.
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        type: "PAID_AFTER_CANCEL",
        message:
          "Payment arrived after this order was cancelled. Check stock and ship it, or refund the customer.",
      },
    });
    return;
  }

  await afterOrderConfirmed(tx, order.id);
}

/**
 * Bookkeeping once an order is definitely happening (paid, or placed with
 * cash on delivery / bank transfer): best-seller counts and removing the
 * bought items from the customer's saved cart, and closing their open checkouts
 * (so no abandoned-checkout reminder goes out).
 */
export async function afterOrderConfirmed(tx: Tx, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      userId: true,
      email: true,
      items: { select: { productId: true, variantId: true, quantity: true } },
    },
  });
  const byProduct = new Map<string, number>();
  for (const item of order.items) {
    if (item.productId) {
      byProduct.set(item.productId, (byProduct.get(item.productId) ?? 0) + item.quantity);
    }
  }
  for (const [productId, quantity] of byProduct) {
    await tx.product.updateMany({
      where: { id: productId },
      data: { unitsSold: { increment: quantity } },
    });
  }
  if (order.userId) {
    const variantIds = order.items.flatMap((i) => (i.variantId ? [i.variantId] : []));
    await tx.cartItem.deleteMany({
      where: { cart: { userId: order.userId }, variantId: { in: variantIds } },
    });
  }
  await markCheckoutsConverted(tx, { id: orderId, userId: order.userId, email: order.email });
}

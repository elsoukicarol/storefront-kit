"use server";

import { refresh, updateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { issuesByPath } from "@/lib/products/editor";
import { draftOrderSchema, draftPreviewSchema } from "@/lib/orders/draft";
import { refundInputSchema } from "@/lib/orders/refunds";
import { shipmentInputSchema } from "@/lib/orders/tracking";
import { refundableCents } from "@/lib/orders/workflow";
import { can } from "@/lib/permissions/permissions";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import {
  deleteDraft,
  markDraftPaid,
  priceDraft,
  saveDraftOrder,
  sendPaymentLink,
} from "@/server/admin/orders/draft";
import { searchCustomers, searchVariants } from "@/server/admin/orders/queries";
import { refundOrder } from "@/server/admin/orders/refunds";
import {
  addOrderNote,
  addShipment,
  cancelOrder,
  changeOrderStatus,
  markOrderPaid,
} from "@/server/admin/orders/workflow";
import { CATALOG_TAG } from "@/server/catalog/queries";
import { db } from "@/server/db";
import {
  sendNewOrderEmails,
  sendPaymentRequestEmail,
  sendRefundEmail,
  sendShippedEmail,
} from "@/server/orders/emails";
import { providerFor } from "@/server/providers/payments";

const idSchema = z.string().min(1).max(64);

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new UserFacingError("Some fields need attention.", issuesByPath(parsed.error));
  }
  return parsed.data;
}

export async function markOrderPaidAction(orderId: string): Promise<ActionResult> {
  return withPermission("orders.fulfill", async (user) => {
    await markOrderPaid(parse(idSchema, orderId), user);
    refresh();
  });
}

export async function changeOrderStatusAction(
  orderId: string,
  to: "PROCESSING" | "DELIVERED",
): Promise<ActionResult> {
  return withPermission("orders.fulfill", async (user) => {
    await changeOrderStatus(
      parse(idSchema, orderId),
      parse(z.enum(["PROCESSING", "DELIVERED"]), to),
      user,
    );
    refresh();
  });
}

export async function addShipmentAction(input: unknown): Promise<ActionResult> {
  return withPermission("orders.fulfill", async (user) => {
    const data = parse(shipmentInputSchema, input);
    const { shipmentId } = await addShipment(data, user);
    if (data.notify) after(() => sendShippedEmail(data.orderId, shipmentId));
    refresh();
  });
}

export async function addOrderNoteAction(orderId: string, body: unknown): Promise<ActionResult> {
  return withPermission("orders.fulfill", async (user) => {
    const text = parse(
      z
        .string()
        .trim()
        .min(1, "Write a note first.")
        .max(2_000, "Keep notes under 2,000 characters."),
      body,
    );
    await addOrderNote(parse(idSchema, orderId), text, user);
    refresh();
  });
}

export async function refundOrderAction(
  input: unknown,
): Promise<ActionResult<{ amountCents: number; restocked: number }>> {
  return withPermission("orders.refund", async (user) => {
    const data = parse(refundInputSchema, input);
    const outcome = await refundOrder(data, user);
    if (data.notify) after(() => sendRefundEmail(data.orderId, outcome.refundId));
    if (outcome.restocked > 0) updateTag(CATALOG_TAG);
    refresh();
    return { amountCents: outcome.amountCents, restocked: outcome.restocked };
  });
}

const cancelSchema = z.object({
  orderId: idSchema,
  restock: z.boolean(),
  refund: z.boolean(),
  notify: z.boolean(),
  reason: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null)
    .nullable(),
});

/**
 * Cancel, optionally refunding what was paid first. An open online checkout
 * is closed at the provider before anything changes, so the customer can't
 * pay a cancelled order.
 */
export async function cancelOrderAction(
  input: unknown,
): Promise<ActionResult<{ restocked: number }>> {
  return withPermission("orders.cancel", async (user) => {
    const data = parse(cancelSchema, input);
    const order = await db.order.findUnique({
      where: { id: data.orderId },
      select: {
        status: true,
        paymentStatus: true,
        paymentMethod: true,
        paymentProvider: true,
        totalCents: true,
        refundedCents: true,
        stripeCheckoutSessionId: true,
        items: { select: { id: true, quantity: true, refundedQuantity: true } },
      },
    });
    if (!order) throw new UserFacingError("That order no longer exists.");

    if (order.paymentStatus === "UNPAID" && order.stripeCheckoutSessionId) {
      const state = await providerFor(order.paymentProvider)
        .expireCheckoutSession(order.stripeCheckoutSessionId)
        .catch(() => null);
      if (state !== "expired") {
        throw new UserFacingError(
          state === "completed"
            ? "The customer has just paid this order. Reload to see it."
            : "Couldn't close the customer's payment page, so the order wasn't cancelled. Try again in a moment.",
        );
      }
    }

    const toRefund = refundableCents(order);
    if (data.refund && toRefund > 0) {
      if (!can(user.role, "orders.refund")) {
        throw new UserFacingError("You don't have permission to refund orders. Ask an admin.");
      }
      const outcome = await refundOrder(
        {
          orderId: data.orderId,
          items: order.items
            .filter((i) => i.quantity > i.refundedQuantity)
            .map((i) => ({ orderItemId: i.id, quantity: i.quantity - i.refundedQuantity })),
          amountCents: toRefund,
          restock: false, // the cancellation restocks
          notify: false,
          reason: data.reason ?? "Order cancelled",
        },
        user,
      );
      if (data.notify) after(() => sendRefundEmail(data.orderId, outcome.refundId));
    }
    const result = await cancelOrder(
      data.orderId,
      { restock: data.restock, reason: data.reason },
      user,
    );
    if (result.restocked > 0) updateTag(CATALOG_TAG);
    refresh();
    return result;
  });
}

// ───────────────────────── Draft orders ─────────────────────────

export type DraftPreview = {
  shippingError: string | null;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  pricesIncludeTax: boolean;
  taxName: string | null;
  shippingOptions: { id: string; name: string; priceCents: number }[];
};

/** Live totals for the draft editor; nothing is saved. */
export async function previewDraftAction(input: unknown): Promise<ActionResult<DraftPreview>> {
  return withPermission("orders.create", async () => {
    const data = parse(draftPreviewSchema, input);
    const { quote, shippingOptions, shippingError } = await priceDraft(data);
    return {
      shippingError,
      subtotalCents: quote.subtotalCents,
      discountCents: quote.discountCents,
      shippingCents: quote.shippingCents,
      taxCents: quote.taxCents,
      totalCents: quote.totalCents,
      pricesIncludeTax: quote.pricesIncludeTax,
      taxName: quote.tax?.name ?? null,
      shippingOptions,
    };
  });
}

export async function saveDraftAction(
  input: unknown,
): Promise<ActionResult<{ id: string; number: number }>> {
  return withPermission("orders.create", async (user) => {
    const saved = await saveDraftOrder(parse(draftOrderSchema, input), user);
    refresh();
    return saved;
  });
}

export async function sendPaymentLinkAction(
  orderId: string,
): Promise<ActionResult<{ url: string; emailed: boolean }>> {
  return withPermission("orders.create", async (user) => {
    const id = parse(idSchema, orderId);
    const link = await sendPaymentLink(id, user);
    const emailed = await sendPaymentRequestEmail(id, link.expiresAt);
    updateTag(CATALOG_TAG);
    refresh();
    return { url: link.url, emailed };
  });
}

/** Email an open payment link again. */
export async function resendPaymentLinkAction(orderId: string): Promise<ActionResult> {
  return withPermission("orders.create", async () => {
    const order = await db.order.findUnique({
      where: { id: parse(idSchema, orderId) },
      select: {
        id: true,
        status: true,
        paymentStatus: true,
        paymentLinkUrl: true,
        reservationExpiresAt: true,
      },
    });
    if (
      !order?.paymentLinkUrl ||
      order.status !== "PENDING" ||
      order.paymentStatus !== "UNPAID" ||
      !order.reservationExpiresAt ||
      order.reservationExpiresAt < new Date()
    ) {
      throw new UserFacingError("This order has no open payment link.");
    }
    const sent = await sendPaymentRequestEmail(order.id, order.reservationExpiresAt);
    if (!sent) throw new UserFacingError("The email couldn't be sent. Try again in a moment.");
    refresh();
  });
}

export async function markDraftPaidAction(orderId: string, notify: boolean): Promise<ActionResult> {
  return withPermission("orders.create", async (user) => {
    const id = parse(idSchema, orderId);
    await markDraftPaid(id, user);
    if (notify) after(() => sendNewOrderEmails(id));
    updateTag(CATALOG_TAG);
    refresh();
  });
}

export async function deleteDraftAction(orderId: string): Promise<ActionResult> {
  return withPermission("orders.create", async (user) => {
    await deleteDraft(parse(idSchema, orderId), user);
  });
}

export async function searchCustomersAction(q: string) {
  return withPermission("orders.create", async () =>
    searchCustomers(parse(z.string().max(100), q)),
  );
}

export async function searchVariantsAction(q: string) {
  return withPermission("orders.create", async () => searchVariants(parse(z.string().max(100), q)));
}

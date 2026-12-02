import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { carrierName, trackingUrl, type ShipmentInput } from "@/lib/orders/tracking";
import {
  availableActions,
  ORDER_STATUS_LABEL,
  type ManualTransition,
  type OrderActions,
  type WorkflowOrder,
} from "@/lib/orders/workflow";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { returnToStock } from "@/server/orders/stock";

type Tx = Prisma.TransactionClient;

export type LockedOrder = WorkflowOrder & {
  id: string;
  number: number;
  email: string;
  currency: string;
};

/**
 * Lock an order for the rest of the transaction and re-check that `action`
 * is allowed in its current state, so two people clicking at once (or a
 * webhook landing meanwhile) can't both act on a stale page.
 */
export async function lockOrder(
  tx: Tx,
  orderId: string,
  action: keyof OrderActions | null,
): Promise<LockedOrder> {
  const [row] = await tx.$queryRaw<LockedOrder[]>`
    SELECT id, number, email, currency, status, "paymentStatus", "paymentMethod",
           "paymentProvider", "totalCents", "refundedCents"
    FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  if (!row) throw new UserFacingError("That order no longer exists.");
  if (action && !availableActions(row)[action]) {
    throw new UserFacingError(
      `This order is now ${ORDER_STATUS_LABEL[row.status].toLowerCase()}, so that's no longer possible. Reload to see its latest state.`,
    );
  }
  return row;
}

const event = (
  tx: Tx,
  orderId: string,
  actor: CurrentUser,
  type: string,
  message: string,
  data?: Prisma.InputJsonValue,
) => tx.orderEvent.create({ data: { orderId, type, message, actorId: actor.id, data } });

/** Record money received outside the store: bank transfer arrived, cash collected. */
export async function markOrderPaid(orderId: string, actor: CurrentUser): Promise<void> {
  await db.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId, "markPaid");
    const now = new Date();
    await tx.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: "PAID",
        paidAt: now,
        ...(order.status === "PENDING" ? { status: "PAID" } : {}),
      },
    });
    await event(tx, orderId, actor, "PAID", `Payment marked as received by ${actor.email}.`);
    await audit(
      actor,
      {
        action: "order.markPaid",
        entityType: "order",
        entityId: orderId,
        summary: `Marked order ${order.number} as paid`,
        diff: { paymentStatus: [order.paymentStatus, "PAID"] },
      },
      tx,
    );
  });
}

export async function changeOrderStatus(
  orderId: string,
  to: ManualTransition,
  actor: CurrentUser,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const order = await lockOrder(
      tx,
      orderId,
      to === "PROCESSING" ? "startProcessing" : "markDelivered",
    );
    await tx.order.update({
      where: { id: orderId },
      data: { status: to, ...(to === "DELIVERED" ? { deliveredAt: new Date() } : {}) },
    });
    await event(
      tx,
      orderId,
      actor,
      "STATUS_CHANGED",
      to === "PROCESSING" ? "Order is being prepared." : "Order marked as delivered.",
      { from: order.status, to },
    );
    await audit(
      actor,
      {
        action: "order.status",
        entityType: "order",
        entityId: orderId,
        summary: `Order ${order.number}: ${ORDER_STATUS_LABEL[order.status]} → ${ORDER_STATUS_LABEL[to]}`,
        diff: { status: [order.status, to] },
      },
      tx,
    );
  });
}

/** Add a parcel with tracking. The first one moves the order to Shipped. */
export async function addShipment(
  input: ShipmentInput,
  actor: CurrentUser,
): Promise<{ shipmentId: string }> {
  return db.$transaction(async (tx) => {
    const order = await lockOrder(tx, input.orderId, "ship");
    const carrier = carrierName(input);
    const shipment = await tx.shipment.create({
      data: {
        orderId: order.id,
        carrier,
        trackingNumber: input.trackingNumber,
        trackingUrl: trackingUrl(input),
        createdById: actor.id,
      },
      select: { id: true },
    });
    if (order.status !== "SHIPPED") {
      await tx.order.update({
        where: { id: order.id },
        data: { status: "SHIPPED", shippedAt: new Date() },
      });
    }
    await event(
      tx,
      order.id,
      actor,
      "SHIPPED",
      `Shipped with ${carrier} (tracking ${input.trackingNumber}).`,
      { shipmentId: shipment.id },
    );
    await audit(
      actor,
      {
        action: "order.ship",
        entityType: "order",
        entityId: order.id,
        summary: `Shipped order ${order.number} with ${carrier} (${input.trackingNumber})`,
        diff: order.status !== "SHIPPED" ? { status: [order.status, "SHIPPED"] } : null,
      },
      tx,
    );
    return { shipmentId: shipment.id };
  });
}

/**
 * Cancel an order that hasn't shipped. Stock goes back unless staff say
 * otherwise (e.g. the goods were damaged). Money is refunded separately
 * (the caller runs the refund first when asked), so a provider failure
 * never leaves an order cancelled with the money kept by accident.
 */
export async function cancelOrder(
  orderId: string,
  options: { restock: boolean; reason: string | null },
  actor: CurrentUser,
): Promise<{ restocked: number }> {
  return db.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId, "cancel");
    await tx.order.update({
      where: { id: orderId },
      data: { status: "CANCELLED", cancelledAt: new Date(), reservationExpiresAt: null },
    });
    const returned = options.restock
      ? await returnToStock(tx, orderId, "all", "ORDER_CANCELLED", actor.id)
      : [];
    const restocked = returned.reduce((sum, r) => sum + r.quantity, 0);
    await event(
      tx,
      orderId,
      actor,
      "CANCELLED",
      [
        "Order cancelled.",
        options.reason ? `Reason: ${options.reason}.` : null,
        restocked > 0 ? `${restocked} item${restocked === 1 ? "" : "s"} put back in stock.` : null,
      ]
        .filter(Boolean)
        .join(" "),
    );
    await audit(
      actor,
      {
        action: "order.cancel",
        entityType: "order",
        entityId: orderId,
        summary: `Cancelled order ${order.number}${options.reason ? ` (${options.reason})` : ""}`,
        diff: { status: [order.status, "CANCELLED"] },
      },
      tx,
    );
    return { restocked };
  });
}

/** Internal note on the timeline (never shown to the customer). */
export async function addOrderNote(orderId: string, body: string, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    await lockOrder(tx, orderId, null);
    await event(tx, orderId, actor, "NOTE", body);
  });
}

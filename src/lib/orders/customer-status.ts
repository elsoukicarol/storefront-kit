/**
 * How an order's state is described to the customer (account pages, emails).
 * Internal states are collapsed into what a shopper cares about.
 */

export type OrderStatusValue =
  "DRAFT" | "PENDING" | "PAID" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED";
export type PaymentStatusValue =
  "UNPAID" | "AWAITING" | "PAID" | "PARTIALLY_REFUNDED" | "REFUNDED" | "FAILED";

export type StatusTone = "neutral" | "progress" | "success" | "warning" | "danger";

export function customerOrderStatus(order: {
  status: OrderStatusValue;
  paymentStatus: PaymentStatusValue;
}): { label: string; tone: StatusTone } {
  if (order.status === "CANCELLED") return { label: "Cancelled", tone: "danger" };
  if (order.paymentStatus === "REFUNDED") return { label: "Refunded", tone: "neutral" };
  if (order.paymentStatus === "FAILED") return { label: "Payment failed", tone: "danger" };
  switch (order.status) {
    case "DELIVERED":
      return { label: "Delivered", tone: "success" };
    case "SHIPPED":
      return { label: "Shipped", tone: "progress" };
    case "PAID":
    case "PROCESSING":
      return { label: "Processing", tone: "progress" };
    default:
      return order.paymentStatus === "AWAITING"
        ? { label: "Awaiting payment", tone: "warning" }
        : { label: "Payment pending", tone: "warning" };
  }
}

export type TimelineStep = { key: string; label: string; at: Date | null; done: boolean };

/** The happy-path steps, with dates where they happened. Cancelled orders stop where they were. */
export function customerTimeline(order: {
  status: OrderStatusValue;
  createdAt: Date;
  placedAt: Date | null;
  paidAt: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
}): TimelineStep[] {
  const steps: TimelineStep[] = [
    { key: "placed", label: "Order placed", at: order.placedAt ?? order.createdAt, done: true },
    { key: "paid", label: "Payment confirmed", at: order.paidAt, done: !!order.paidAt },
    { key: "shipped", label: "Shipped", at: order.shippedAt, done: !!order.shippedAt },
    { key: "delivered", label: "Delivered", at: order.deliveredAt, done: !!order.deliveredAt },
  ];
  if (order.status === "CANCELLED") {
    return [
      ...steps.filter((s) => s.done),
      { key: "cancelled", label: "Cancelled", at: order.cancelledAt, done: true },
    ];
  }
  return steps;
}

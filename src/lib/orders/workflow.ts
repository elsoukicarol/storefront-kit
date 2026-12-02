/**
 * What staff can do with an order, given its state. Pure, so the order page
 * shows exactly the buttons the server will accept, and both are tested.
 *
 * Happy path: PENDING → PAID → PROCESSING → SHIPPED → DELIVERED.
 * Payment moves an order to PAID (webhook, or "mark as paid" for offline
 * methods). Cash on delivery orders may ship before they are paid.
 */
import type { OrderStatusValue, PaymentStatusValue } from "./customer-status";

export type PaymentMethodValue = "STRIPE" | "CASH_ON_DELIVERY" | "BANK_TRANSFER" | "MANUAL";

export type WorkflowOrder = {
  status: OrderStatusValue;
  paymentStatus: PaymentStatusValue;
  paymentMethod: PaymentMethodValue;
  /** "stripe" / "test" when paid online; null for offline methods. */
  paymentProvider: string | null;
  totalCents: number;
  refundedCents: number;
};

export const ORDER_STATUS_LABEL: Record<OrderStatusValue, string> = {
  DRAFT: "Draft",
  PENDING: "Pending",
  PAID: "Paid",
  PROCESSING: "Processing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatusValue, string> = {
  UNPAID: "Unpaid",
  AWAITING: "Awaiting payment",
  PAID: "Paid",
  PARTIALLY_REFUNDED: "Partially refunded",
  REFUNDED: "Refunded",
  FAILED: "Failed",
};

export type BadgeTone = "default" | "success" | "warning" | "danger" | "muted";

export const ORDER_STATUS_TONE: Record<OrderStatusValue, BadgeTone> = {
  DRAFT: "muted",
  PENDING: "warning",
  PAID: "default",
  PROCESSING: "default",
  SHIPPED: "default",
  DELIVERED: "success",
  CANCELLED: "danger",
};

export const PAYMENT_STATUS_TONE: Record<PaymentStatusValue, BadgeTone> = {
  UNPAID: "warning",
  AWAITING: "warning",
  PAID: "success",
  PARTIALLY_REFUNDED: "muted",
  REFUNDED: "muted",
  FAILED: "danger",
};

const OFFLINE_METHODS: readonly PaymentMethodValue[] = [
  "CASH_ON_DELIVERY",
  "BANK_TRANSFER",
  "MANUAL",
];

/** Money was received (and not all of it given back). */
export function hasPayment(order: Pick<WorkflowOrder, "paymentStatus">): boolean {
  return order.paymentStatus === "PAID" || order.paymentStatus === "PARTIALLY_REFUNDED";
}

/** What can still be refunded, in order currency. */
export function refundableCents(order: WorkflowOrder): number {
  return hasPayment(order) ? Math.max(0, order.totalCents - order.refundedCents) : 0;
}

/** Refunds of online payments go through the provider; offline ones are only recorded. */
export function refundGoesThroughProvider(order: WorkflowOrder): boolean {
  return order.paymentMethod === "STRIPE" && order.paymentProvider !== null;
}

export type OrderActions = {
  markPaid: boolean;
  startProcessing: boolean;
  ship: boolean;
  markDelivered: boolean;
  cancel: boolean;
  refund: boolean;
};

export function availableActions(order: WorkflowOrder): OrderActions {
  const { status, paymentStatus } = order;
  const open = status !== "CANCELLED" && status !== "DRAFT";
  const codAwaiting = order.paymentMethod === "CASH_ON_DELIVERY" && paymentStatus === "AWAITING";
  return {
    // Online payments are only ever marked paid by the provider's webhook.
    markPaid:
      open &&
      OFFLINE_METHODS.includes(order.paymentMethod) &&
      (paymentStatus === "AWAITING" || paymentStatus === "UNPAID"),
    startProcessing: status === "PAID",
    // Shipping again while SHIPPED adds another parcel (split shipments).
    ship:
      status === "PAID" ||
      status === "PROCESSING" ||
      status === "SHIPPED" ||
      (status === "PENDING" && codAwaiting),
    markDelivered: status === "SHIPPED",
    cancel: status === "PENDING" || status === "PAID" || status === "PROCESSING",
    refund: refundableCents(order) > 0,
  };
}

export type ManualTransition = "PROCESSING" | "DELIVERED";

/** Status changes made with a single button (shipping and cancelling have their own forms). */
export function canTransition(order: WorkflowOrder, to: ManualTransition): boolean {
  const actions = availableActions(order);
  return to === "PROCESSING" ? actions.startProcessing : actions.markDelivered;
}

/** The payment status after a refund brings the refunded total to `refundedCents`. */
export function paymentStatusAfterRefund(
  totalCents: number,
  refundedCents: number,
): "PAID" | "PARTIALLY_REFUNDED" | "REFUNDED" {
  if (refundedCents <= 0) return "PAID";
  return refundedCents >= totalCents ? "REFUNDED" : "PARTIALLY_REFUNDED";
}

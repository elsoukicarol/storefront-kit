/**
 * Payment providers. The store only needs three things from one: start a hosted
 * checkout for an order, cancel it, and tell us (via webhooks) what happened.
 * Everything the provider reports is turned into a `PaymentEvent`, so order
 * logic never depends on provider-specific payloads.
 */

export type CheckoutSessionInput = {
  orderId: string;
  orderNumber: number;
  currency: string;
  email: string;
  lineItems: { name: string; quantity: number; unitAmountCents: number; imageUrl: string | null }[];
  /** Added as a line item when prices exclude tax; zero otherwise. */
  taxCents: number;
  shipping: { name: string; amountCents: number } | null;
  discount: { name: string; amountCents: number } | null;
  /** The provider must not accept payment after this. */
  expiresAt: Date;
  successUrl: string;
  cancelUrl: string;
};

export type CheckoutSession = { id: string; url: string };

export type PaymentEvent =
  | {
      kind: "checkout.completed" | "checkout.asyncSucceeded";
      eventId: string;
      sessionId: string;
      paymentIntentId: string | null;
      /** False when the method settles later (bank debits): wait for asyncSucceeded. */
      paid: boolean;
      amountTotalCents: number | null;
      currency: string | null;
    }
  | { kind: "checkout.asyncFailed" | "checkout.expired"; eventId: string; sessionId: string }
  | {
      kind: "charge.refunded";
      eventId: string;
      paymentIntentId: string;
      amountRefundedCents: number;
    }
  | { kind: "ignored"; eventId: string; type: string };

export type RefundRequest = {
  paymentIntentId: string;
  amountCents: number;
  /** Our Refund row id: makes retries safe (the provider refunds once). */
  refundId: string;
  orderId: string;
};

/** "pending" means accepted and on its way (some methods settle refunds later). */
export type RefundResult = { id: string; status: "succeeded" | "pending" | "failed" };

export type PaymentProvider = {
  id: "stripe" | "test";
  createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSession>;
  /**
   * Stop a session from being paid. Returns "completed" when it was already paid
   * (so the order must not be cancelled), otherwise "expired".
   */
  expireCheckoutSession(sessionId: string): Promise<"expired" | "completed">;
  /** Give money back on a payment. Throws when the provider refuses. */
  refund(request: RefundRequest): Promise<RefundResult>;
};

export class WebhookSignatureError extends Error {
  constructor(message = "Invalid webhook signature") {
    super(message);
    this.name = "WebhookSignatureError";
  }
}

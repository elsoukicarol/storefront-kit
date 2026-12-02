/**
 * Refund math. Staff pick items (and optionally shipping) and get a suggested
 * amount they can still edit; the server validates the final numbers against
 * what's left to refund. Pure.
 */
import { z } from "zod";

export type RefundableItem = {
  id: string;
  quantity: number;
  refundedQuantity: number;
  /** What the customer paid for the line: after discounts, plus tax when prices exclude it. */
  totalCents: number;
  taxCents: number;
};

export type RefundableOrder = {
  totalCents: number;
  refundedCents: number;
  shippingCents: number;
  taxCents: number;
  pricesIncludeTax: boolean;
  items: readonly RefundableItem[];
};

export const refundInputSchema = z.object({
  orderId: z.string().min(1),
  items: z
    .array(z.object({ orderItemId: z.string().min(1), quantity: z.int().min(1).max(100_000) }))
    .max(500),
  amountCents: z.int("Enter an amount.").min(1, "Enter an amount above zero."),
  restock: z.boolean(),
  notify: z.boolean(),
  reason: z
    .string()
    .trim()
    .max(500, "Keep the reason under 500 characters.")
    .transform((v) => v || null)
    .nullable(),
});
export type RefundInput = z.output<typeof refundInputSchema>;

/**
 * What `units` more units of a line are worth, given `already` were refunded.
 * Splits the line total so that refunding every unit (in any steps) adds up
 * to the line total exactly, with no rounding drift.
 */
export function itemRefundCents(
  item: RefundableItem,
  units: number,
  already = item.refundedQuantity,
) {
  const share = (n: number) => Math.round((item.totalCents * n) / item.quantity);
  const end = Math.min(item.quantity, already + units);
  return share(end) - share(already);
}

/** Shipping as the customer paid it, including its tax when prices exclude tax. */
export function shippingRefundCents(order: RefundableOrder): number {
  if (order.pricesIncludeTax) return order.shippingCents;
  const itemTax = order.items.reduce((sum, item) => sum + item.taxCents, 0);
  return order.shippingCents + Math.max(0, order.taxCents - itemTax);
}

export function remainingRefundCents(order: Pick<RefundableOrder, "totalCents" | "refundedCents">) {
  return Math.max(0, order.totalCents - order.refundedCents);
}

/** The amount to suggest for a selection, capped at what's left to refund. */
export function suggestRefundCents(
  order: RefundableOrder,
  selection: readonly { orderItemId: string; quantity: number }[],
  includeShipping: boolean,
): number {
  const byId = new Map(order.items.map((item) => [item.id, item]));
  let cents = includeShipping ? shippingRefundCents(order) : 0;
  for (const { orderItemId, quantity } of selection) {
    const item = byId.get(orderItemId);
    if (item && quantity > 0) cents += itemRefundCents(item, quantity);
  }
  return Math.min(cents, remainingRefundCents(order));
}

/** Field errors for a refund, or null when it can go ahead. */
export function checkRefund(
  order: RefundableOrder,
  input: Pick<RefundInput, "items" | "amountCents" | "restock">,
): Record<string, string> | null {
  const errors: Record<string, string> = {};
  const byId = new Map(order.items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  for (const [index, { orderItemId, quantity }] of input.items.entries()) {
    const item = byId.get(orderItemId);
    if (!item || seen.has(orderItemId)) {
      errors[`items.${index}`] = "That item isn't part of this order.";
      continue;
    }
    seen.add(orderItemId);
    const left = item.quantity - item.refundedQuantity;
    if (quantity > left) {
      errors[`items.${index}`] =
        left === 0 ? "This item was already refunded." : `Only ${left} left to refund.`;
    }
  }
  const remaining = remainingRefundCents(order);
  if (remaining === 0) errors.amountCents = "This order has nothing left to refund.";
  else if (input.amountCents > remaining)
    errors.amountCents = "That's more than is left to refund.";
  if (input.restock && input.items.length === 0) {
    errors.restock = "Choose the items to put back in stock.";
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

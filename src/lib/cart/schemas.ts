/**
 * Validation of cart data sent by the browser. Server only in practice: kept apart
 * from ./cart.ts so the storefront's client bundle doesn't include zod.
 */
import { z } from "zod";

import { MAX_CART_LINES, MAX_LINE_QUANTITY, normalizeLines, type CartLine } from "./cart";

export const cartLineSchema = z.object({
  variantId: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
});

/**
 * Lines sent by the browser (from localStorage). Parsed leniently: bad entries
 * are dropped rather than rejecting the whole cart.
 */
export function parseGuestLines(input: unknown): CartLine[] {
  if (!Array.isArray(input)) return [];
  const lines: CartLine[] = [];
  for (const item of input.slice(0, MAX_CART_LINES * 2)) {
    const parsed = cartLineSchema.safeParse(item);
    if (parsed.success) lines.push(parsed.data);
  }
  return normalizeLines(lines);
}

export const cartOpSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("add"),
    variantId: z.string().min(1).max(64),
    quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  }),
  z.object({
    type: z.literal("set"),
    variantId: z.string().min(1).max(64),
    quantity: z.number().int().min(0).max(MAX_LINE_QUANTITY),
  }),
  z.object({ type: z.literal("remove"), variantId: z.string().min(1).max(64) }),
  z.object({ type: z.literal("clear") }),
]);

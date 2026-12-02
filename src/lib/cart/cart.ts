/**
 * Cart rules, shared by guest carts (localStorage) and saved carts (DB).
 *
 * A cart is just a list of `{ variantId, quantity }` lines. Prices, titles and
 * stock are never stored with it: they are looked up on the server every time
 * the cart is shown, so the client can't influence what anything costs.
 */
import { z } from "zod";

export const MAX_LINE_QUANTITY = 99;
export const MAX_CART_LINES = 50;

export type CartLine = { variantId: string; quantity: number };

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

/** Merge duplicate variants, drop empty lines, clamp quantities, cap the line count. */
export function normalizeLines(lines: readonly CartLine[]): CartLine[] {
  const byVariant = new Map<string, number>();
  for (const { variantId, quantity } of lines) {
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    byVariant.set(variantId, (byVariant.get(variantId) ?? 0) + Math.floor(quantity));
  }
  const merged = [...byVariant].slice(0, MAX_CART_LINES);
  return merged.map(([variantId, quantity]) => ({
    variantId,
    quantity: Math.min(quantity, MAX_LINE_QUANTITY),
  }));
}

export type CartOp =
  | { type: "add"; variantId: string; quantity: number }
  | { type: "set"; variantId: string; quantity: number }
  | { type: "remove"; variantId: string }
  | { type: "clear" };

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

export function applyCartOp(lines: readonly CartLine[], op: CartOp): CartLine[] {
  switch (op.type) {
    case "add": {
      const existing = lines.some((l) => l.variantId === op.variantId);
      // A new line can't push the cart past the line limit; adding to an existing one can.
      if (!existing && lines.length >= MAX_CART_LINES) return [...lines];
      return normalizeLines([...lines, { variantId: op.variantId, quantity: op.quantity }]);
    }
    case "set":
      return normalizeLines(
        op.quantity <= 0
          ? lines.filter((l) => l.variantId !== op.variantId)
          : lines.map((l) => (l.variantId === op.variantId ? { ...l, quantity: op.quantity } : l)),
      );
    case "remove":
      return lines.filter((l) => l.variantId !== op.variantId);
    case "clear":
      return [];
  }
}

/**
 * Combine a guest cart into a saved cart after sign-in. Quantities for the same
 * variant are added together (then clamped), so nothing the shopper picked is lost.
 * Saved lines keep their order; new guest lines go at the end.
 */
export function mergeCarts(saved: readonly CartLine[], guest: readonly CartLine[]): CartLine[] {
  return normalizeLines([...saved, ...guest]);
}

// ───────────────────────── Availability ─────────────────────────

export type VariantAvailability = {
  /** False when the product is archived, a draft, scheduled or deleted. */
  purchasable: boolean;
  stock: number;
  allowBackorder: boolean;
};

export type LineIssue = "unavailable" | "soldOut" | "reduced" | null;

/** The most a shopper can put in the cart for one variant right now. */
export function maxQuantityFor(variant: VariantAvailability): number {
  if (!variant.purchasable) return 0;
  if (variant.allowBackorder) return MAX_LINE_QUANTITY;
  return Math.max(0, Math.min(variant.stock, MAX_LINE_QUANTITY));
}

/**
 * Check a line against current stock. Lines that can't be bought at all are kept
 * (flagged) so the shopper sees what happened; quantities above stock are lowered.
 */
export function reconcileLine(
  line: CartLine,
  variant: VariantAvailability | undefined,
): { quantity: number; maxQuantity: number; issue: LineIssue } {
  if (!variant || !variant.purchasable) {
    return { quantity: line.quantity, maxQuantity: 0, issue: "unavailable" };
  }
  const maxQuantity = maxQuantityFor(variant);
  if (maxQuantity === 0) return { quantity: line.quantity, maxQuantity, issue: "soldOut" };
  if (line.quantity > maxQuantity) return { quantity: maxQuantity, maxQuantity, issue: "reduced" };
  return { quantity: line.quantity, maxQuantity, issue: null };
}

export function issueMessage(issue: LineIssue, title: string, quantity: number): string | null {
  switch (issue) {
    case "unavailable":
      return `${title} is no longer available.`;
    case "soldOut":
      return `${title} is sold out.`;
    case "reduced":
      return `Only ${quantity} of ${title} ${quantity === 1 ? "is" : "are"} left, so we updated your cart.`;
    default:
      return null;
  }
}

/** Totals over the lines that can actually be bought. */
export function cartTotals(
  lines: readonly { quantity: number; unitPriceCents: number; issue: LineIssue }[],
): { itemCount: number; subtotalCents: number } {
  let itemCount = 0;
  let subtotalCents = 0;
  for (const line of lines) {
    if (line.issue === "unavailable" || line.issue === "soldOut") continue;
    itemCount += line.quantity;
    subtotalCents += line.quantity * line.unitPriceCents;
  }
  return { itemCount, subtotalCents };
}

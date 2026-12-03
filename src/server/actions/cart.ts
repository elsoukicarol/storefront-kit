"use server";

import { z } from "zod";

import { applyCartOp, mergeCarts, type CartLine } from "@/lib/cart/cart";
import { cartOpSchema, parseGuestLines } from "@/lib/cart/schemas";
import { getCurrentUser } from "@/server/auth/session";
import { buildCartView, getSavedCartLines, saveCartLines, type CartView } from "@/server/cart/cart";
import { getRequestCurrency } from "@/server/currency";

export type CartActionResult = {
  view: CartView;
  /**
   * For guests: the cart to keep in localStorage. For signed-in shoppers: null,
   * meaning "the server has it now, clear your local copy".
   */
  guestLines: CartLine[] | null;
  /** Feedback for the action that was just performed, e.g. "Only 2 left". */
  message: string | null;
  /** Whose cart this is (null for a guest), so the client can tell when the session changed. */
  userId: string | null;
};

const inputSchema = z.object({
  guestLines: z.unknown(),
  op: cartOpSchema.optional(),
});

/**
 * The one cart endpoint. Guests send their localStorage cart with each call;
 * signed-in shoppers' carts live in the DB, and any guest cart they still have
 * is merged in (that's how "merged on login" happens: the first call after
 * signing in carries the guest cart).
 *
 * Only variant ids and quantities come from the browser. Prices, stock and
 * availability are always looked up here.
 */
export async function cartAction(input: unknown): Promise<CartActionResult> {
  const parsed = inputSchema.safeParse(input);
  const op = parsed.success ? parsed.data.op : undefined;
  const guest = parseGuestLines(parsed.success ? parsed.data.guestLines : []);

  const [user, ctx] = await Promise.all([getCurrentUser(), getRequestCurrency()]);
  const saved = user ? await getSavedCartLines(user.id) : [];
  const base = user ? (guest.length > 0 ? mergeCarts(saved, guest) : saved) : guest;
  const next = op ? applyCartOp(base, op) : base;

  let { view, lines } = await buildCartView(next, ctx);
  let message = op ? feedback(op, next, view) : null;
  if (op?.type === "add" && !base.some((l) => l.variantId === op.variantId)) {
    // Don't leave a dead line behind when someone tries to add something unbuyable.
    const added = view.lines.find((l) => l.variantId === op.variantId);
    if (!added || added.issue === "soldOut" || added.issue === "unavailable") {
      ({ view, lines } = await buildCartView(base, ctx));
      message = added ? `Sorry, ${added.title} is sold out.` : "Sorry, that item isn't available.";
    }
  }
  if (user) await saveCartLines(user.id, saved, lines);

  return { view, guestLines: user ? null : lines, message, userId: user?.id ?? null };
}

function feedback(
  op: z.infer<typeof cartOpSchema>,
  requested: CartLine[],
  view: CartView,
): string | null {
  if (op.type !== "add" && op.type !== "set") return null;
  const line = view.lines.find((l) => l.variantId === op.variantId);
  if (!line) return op.type === "add" ? "Sorry, that item isn't available." : null;
  if (line.issue === "soldOut") return `${line.title} is sold out.`;
  if (line.issue === "unavailable") return `${line.title} is no longer available.`;
  const wanted = requested.find((l) => l.variantId === op.variantId)?.quantity ?? 0;
  if (line.quantity < wanted) {
    return `Only ${line.maxQuantity} available. Your cart has the maximum.`;
  }
  return null;
}

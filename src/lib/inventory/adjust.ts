/**
 * Manual stock adjustments from the admin. "add"/"remove" move stock by an
 * amount; "set" counts the shelf and records the difference. Damaged stock can
 * only be removed, a restock only added.
 */
export const ADJUSTMENT_REASONS = ["RESTOCK", "DAMAGED", "CORRECTION"] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

export const ADJUSTMENT_REASON_LABEL: Record<AdjustmentReason, string> = {
  RESTOCK: "Restock",
  DAMAGED: "Damaged / lost",
  CORRECTION: "Count correction",
};

export type Adjustment = {
  mode: "add" | "remove" | "set";
  quantity: number;
  reason: AdjustmentReason;
};

export type AdjustmentResult =
  { ok: true; delta: number; stockAfter: number } | { ok: false; error: string };

export const MAX_STOCK = 1_000_000;

export function planAdjustment(current: number, adj: Adjustment): AdjustmentResult {
  if (!Number.isInteger(adj.quantity) || adj.quantity < 0 || adj.quantity > MAX_STOCK) {
    return { ok: false, error: "Enter a whole number between 0 and 1,000,000." };
  }
  const delta =
    adj.mode === "add"
      ? adj.quantity
      : adj.mode === "remove"
        ? -adj.quantity
        : adj.quantity - current;
  if (delta === 0) return { ok: false, error: "That doesn't change the stock." };
  if (adj.reason === "RESTOCK" && delta < 0) {
    return { ok: false, error: "A restock can only add stock." };
  }
  if (adj.reason === "DAMAGED" && delta > 0) {
    return { ok: false, error: "Damaged stock can only be removed." };
  }
  const stockAfter = current + delta;
  // Negative stock is allowed only as the result of backorders, never by hand.
  if (stockAfter < 0) {
    return { ok: false, error: `Only ${Math.max(current, 0)} in stock; you can't remove more.` };
  }
  return { ok: true, delta, stockAfter };
}

export type StockLevel = "out" | "low" | "ok";

export function stockLevel(stock: number, lowStockThreshold: number): StockLevel {
  if (stock <= 0) return "out";
  if (stock <= lowStockThreshold) return "low";
  return "ok";
}

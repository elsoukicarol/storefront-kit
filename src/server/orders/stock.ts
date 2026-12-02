import "server-only";

import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

export type ReturnReason = "CHECKOUT_EXPIRED" | "ORDER_CANCELLED" | "REFUND_RESTOCK";

/**
 * Put an order's items back on sale. Never returns more than the order
 * actually took from stock (minus what earlier cancellations or refunds
 * already returned), so cancelling after a restocking refund, or refunding a
 * cancelled order, can't inflate stock. Drafts never took stock, so nothing
 * comes back for them.
 *
 * `wanted` limits which variants and how many; "all" returns everything left.
 * Rows are updated in variant-id order, the same lock order as placing an order.
 */
export async function returnToStock(
  tx: Tx,
  orderId: string,
  wanted: "all" | ReadonlyMap<string, number>,
  reason: ReturnReason,
  actorId: string | null = null,
): Promise<{ variantId: string; quantity: number }[]> {
  const movements = await tx.inventoryMovement.groupBy({
    by: ["variantId", "reason"],
    where: { orderId },
    _sum: { delta: true },
  });
  const outstanding = new Map<string, number>();
  for (const m of movements) {
    const delta = m._sum.delta ?? 0;
    // ORDER_PLACED is negative (taken); every return reason is positive.
    outstanding.set(m.variantId, (outstanding.get(m.variantId) ?? 0) - delta);
  }

  const returned: { variantId: string; quantity: number }[] = [];
  for (const variantId of [...outstanding.keys()].sort()) {
    const open = outstanding.get(variantId)!;
    const quantity = Math.min(open, wanted === "all" ? open : (wanted.get(variantId) ?? 0));
    if (quantity <= 0) continue;
    const rows = await tx.$queryRaw<{ stock: number }[]>`
      UPDATE "ProductVariant" SET stock = stock + ${quantity}
      WHERE id = ${variantId} RETURNING stock`;
    if (!rows[0]) continue; // variant deleted since
    await tx.inventoryMovement.create({
      data: { variantId, delta: quantity, stockAfter: rows[0].stock, reason, orderId, actorId },
    });
    returned.push({ variantId, quantity });
  }
  return returned;
}

/**
 * Take stock for an order's lines (locking rows in variant-id order). Returns
 * the title of the first line that ran out, having changed nothing for it;
 * the caller should abort the transaction then.
 */
export async function takeFromStock(
  tx: Tx,
  orderId: string,
  lines: readonly { variantId: string; quantity: number; title: string; allowBackorder: boolean }[],
): Promise<string | null> {
  for (const line of [...lines].sort((a, b) => a.variantId.localeCompare(b.variantId))) {
    const rows = await tx.$queryRaw<{ stock: number }[]>`
      UPDATE "ProductVariant" SET stock = stock - ${line.quantity}
      WHERE id = ${line.variantId} AND (stock >= ${line.quantity} OR ${line.allowBackorder})
      RETURNING stock`;
    if (!rows[0]) return line.title;
    await tx.inventoryMovement.create({
      data: {
        variantId: line.variantId,
        delta: -line.quantity,
        stockAfter: rows[0].stock,
        reason: "ORDER_PLACED",
        orderId,
      },
    });
  }
  return null;
}

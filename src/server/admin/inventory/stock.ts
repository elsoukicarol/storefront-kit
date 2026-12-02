import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { planAdjustment, type Adjustment } from "@/lib/inventory/adjust";
import { UserFacingError } from "@/server/admin/action";

type Tx = Prisma.TransactionClient;

/**
 * Change one variant's stock inside a transaction, recording the movement.
 * The row is locked first, so an order placed at the same moment can't be
 * lost between our read and write.
 */
export async function applyStockAdjustment(
  tx: Tx,
  variantId: string,
  adjustment: Adjustment,
  meta: { actorId: string; note?: string | null; reason?: "IMPORT" },
): Promise<{ before: number; after: number; delta: number }> {
  const [row] = await tx.$queryRaw<{ stock: number }[]>`
    SELECT stock FROM "ProductVariant" WHERE id = ${variantId} FOR UPDATE`;
  if (!row) throw new UserFacingError("That variant no longer exists.");
  const plan = planAdjustment(row.stock, adjustment);
  if (!plan.ok) throw new UserFacingError(plan.error);
  await tx.productVariant.update({ where: { id: variantId }, data: { stock: plan.stockAfter } });
  await tx.inventoryMovement.create({
    data: {
      variantId,
      delta: plan.delta,
      stockAfter: plan.stockAfter,
      reason: meta.reason ?? adjustment.reason,
      note: meta.note || null,
      actorId: meta.actorId,
    },
  });
  return { before: row.stock, after: plan.stockAfter, delta: plan.delta };
}

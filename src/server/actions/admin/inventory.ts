"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { ADJUSTMENT_REASONS } from "@/lib/inventory/adjust";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import { applyStockAdjustment } from "@/server/admin/inventory/stock";
import { audit } from "@/server/audit/log";
import { CATALOG_TAG } from "@/server/catalog/queries";
import { db } from "@/server/db";

const adjustSchema = z.object({
  variantId: z.string().min(1).max(64),
  mode: z.enum(["add", "remove", "set"]),
  quantity: z.number().int(),
  reason: z.enum(ADJUSTMENT_REASONS),
  note: z.string().trim().max(200).optional(),
});

export async function adjustStockAction(input: unknown): Promise<ActionResult<{ stock: number }>> {
  return withPermission("inventory.adjust", async (user) => {
    const parsed = adjustSchema.safeParse(input);
    if (!parsed.success) throw new UserFacingError("Check the quantity and reason.");
    const { variantId, note, ...adjustment } = parsed.data;
    const result = await db.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { title: true, isDefault: true, product: { select: { title: true } } },
      });
      if (!variant) throw new UserFacingError("That variant no longer exists.");
      const change = await applyStockAdjustment(tx, variantId, adjustment, {
        actorId: user.id,
        note,
      });
      const name = variant.isDefault
        ? variant.product.title
        : `${variant.product.title} (${variant.title})`;
      await audit(
        user,
        {
          action: "inventory.adjust",
          entityType: "variant",
          entityId: variantId,
          summary: `${change.delta > 0 ? "+" : ""}${change.delta} ${name}: ${adjustment.reason.toLowerCase()}${note ? `, ${note}` : ""}`,
          diff: { stock: [change.before, change.after] },
        },
        tx,
      );
      return change;
    });
    updateTag(CATALOG_TAG);
    refresh();
    return { stock: result.after };
  });
}

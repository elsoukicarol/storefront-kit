"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { type PriceChange, validatePriceChange } from "@/lib/products/bulk";
import { issuesByPath, productInputSchema } from "@/lib/products/editor";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import {
  addToCollection,
  changePrices,
  deleteProducts,
  duplicateProduct,
  setProductStatus,
  setStockForProducts,
  MAX_BULK,
} from "@/server/admin/products/mutations";
import { saveProduct } from "@/server/admin/products/save";
import { CATALOG_TAG } from "@/server/catalog/queries";

function invalidateCatalog(...slugs: (string | null | undefined)[]) {
  updateTag(CATALOG_TAG);
  for (const slug of slugs) if (slug) updateTag(`product:${slug}`);
}

export async function saveProductAction(
  input: unknown,
): Promise<ActionResult<{ id: string; slug: string }>> {
  return withPermission("products.write", async (user) => {
    const parsed = productInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new UserFacingError("Some fields need attention.", issuesByPath(parsed.error));
    }
    const saved = await saveProduct(parsed.data, user);
    invalidateCatalog(saved.slug, saved.previousSlug);
    return { id: saved.id, slug: saved.slug };
  });
}

const idSchema = z.string().min(1).max(64);
const idsSchema = z.array(idSchema).min(1).max(MAX_BULK);

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new UserFacingError("Invalid request.");
  return parsed.data;
}

export async function duplicateProductAction(id: string): Promise<ActionResult<{ id: string }>> {
  return withPermission("products.write", async (user) => {
    const copy = await duplicateProduct(parse(idSchema, id), user);
    refresh();
    return copy;
  });
}

const bulkSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("status"), status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]) }),
  z.object({
    type: z.literal("price"),
    change: z.object({ mode: z.enum(["percent", "amount", "set"]), value: z.number() }),
  }),
  z.object({ type: z.literal("collection"), collectionId: idSchema }),
  z.object({ type: z.literal("stock"), quantity: z.number().int().min(0).max(1_000_000) }),
]);
export type BulkProductAction = z.infer<typeof bulkSchema>;

/** Bulk actions from the product table; "delete" has its own action (different permission). */
export async function bulkProductAction(
  ids: string[],
  action: BulkProductAction,
): Promise<ActionResult<{ message: string }>> {
  const op = bulkSchema.safeParse(action);
  const permission = op.success && op.data.type === "stock" ? "inventory.adjust" : "products.write";
  return withPermission(permission, async (user) => {
    const productIds = parse(idsSchema, ids);
    if (!op.success) throw new UserFacingError("Invalid request.");
    const plural = (n: number) => `${n} product${n === 1 ? "" : "s"}`;
    let message: string;
    switch (op.data.type) {
      case "status": {
        const n = await setProductStatus(productIds, op.data.status, user);
        const verb = { DRAFT: "Unpublished", ACTIVE: "Published", ARCHIVED: "Archived" }[
          op.data.status
        ];
        message = `${verb} ${plural(n)}.`;
        break;
      }
      case "price": {
        const change = op.data.change as PriceChange;
        const problem = validatePriceChange(change);
        if (problem) throw new UserFacingError(problem);
        message = `Updated prices of ${plural(await changePrices(productIds, change, user))}.`;
        break;
      }
      case "collection":
        message = `Added ${plural(await addToCollection(productIds, op.data.collectionId, user))} to the collection.`;
        break;
      case "stock": {
        const n = await setStockForProducts(productIds, op.data.quantity, user);
        message = `Updated stock of ${n} variant${n === 1 ? "" : "s"}.`;
        break;
      }
    }
    invalidateCatalog();
    refresh();
    return { message };
  });
}

export async function deleteProductsAction(
  ids: string[],
): Promise<ActionResult<{ message: string }>> {
  return withPermission("products.delete", async (user) => {
    const { count, slugs } = await deleteProducts(parse(idsSchema, ids), user);
    invalidateCatalog(...slugs);
    refresh();
    return { message: `Deleted ${count} product${count === 1 ? "" : "s"}.` };
  });
}

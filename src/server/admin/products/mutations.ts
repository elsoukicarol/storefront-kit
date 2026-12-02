import "server-only";

import { applyPriceChange, keepCompareAt, type PriceChange } from "@/lib/products/bulk";
import { uniqueSlug } from "@/lib/text/slug";
import { UserFacingError } from "@/server/admin/action";
import { audit, auditMany } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

import { applyStockAdjustment } from "../inventory/stock";

export const MAX_BULK = 500;

function checkIds(ids: readonly string[]) {
  if (ids.length === 0) throw new UserFacingError("Select at least one product.");
  if (ids.length > MAX_BULK)
    throw new UserFacingError(`Select at most ${MAX_BULK} products at a time.`);
}

async function titles(ids: readonly string[]) {
  return db.product.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, title: true, slug: true },
  });
}

/** A draft copy: same content and images, no SKUs (they must stay unique) and no stock. */
export async function duplicateProduct(id: string, actor: CurrentUser): Promise<{ id: string }> {
  const source = await db.product.findUnique({
    where: { id },
    include: {
      options: { include: { values: true } },
      variants: {
        include: { optionValues: { include: { optionValue: { include: { option: true } } } } },
      },
      images: true,
      collections: { where: { collection: { type: "MANUAL" } } },
    },
  });
  if (!source) throw new UserFacingError("That product no longer exists.");

  const taken = new Set(
    (
      await db.product.findMany({
        where: { slug: { startsWith: `${source.slug}-copy` } },
        select: { slug: true },
      })
    ).map((p) => p.slug),
  );
  const slug = uniqueSlug(`${source.slug}-copy`, taken);

  return db.$transaction(async (tx) => {
    const copy = await tx.product.create({
      data: {
        title: `${source.title} (copy)`,
        slug,
        description: source.description ?? undefined,
        descriptionHtml: source.descriptionHtml,
        status: "DRAFT",
        categoryId: source.categoryId,
        tags: source.tags,
        seoTitle: source.seoTitle,
        seoDescription: source.seoDescription,
        lowStockThreshold: source.lowStockThreshold,
        allowBackorder: source.allowBackorder,
        priceMinCents: source.priceMinCents,
        priceMaxCents: source.priceMaxCents,
      },
    });
    const valueIds = new Map<string, string>();
    for (const option of source.options) {
      const created = await tx.productOption.create({
        data: {
          productId: copy.id,
          name: option.name,
          position: option.position,
          values: { create: option.values.map((v) => ({ value: v.value, position: v.position })) },
        },
        include: { values: true },
      });
      for (const v of created.values) valueIds.set(`${option.name}\u0000${v.value}`, v.id);
    }
    const imageIds = new Map<string, string>();
    for (const image of source.images) {
      const created = await tx.productImage.create({
        data: {
          productId: copy.id,
          mediaId: image.mediaId,
          alt: image.alt,
          position: image.position,
        },
      });
      imageIds.set(image.id, created.id);
    }
    for (const v of source.variants) {
      await tx.productVariant.create({
        data: {
          productId: copy.id,
          title: v.title,
          barcode: v.barcode,
          priceCents: v.priceCents,
          compareAtPriceCents: v.compareAtPriceCents,
          costCents: v.costCents,
          weightGrams: v.weightGrams,
          position: v.position,
          isDefault: v.isDefault,
          stock: 0,
          imageId: v.imageId ? imageIds.get(v.imageId) : null,
          optionValues: {
            create: v.optionValues.map((ov) => ({
              optionValueId: valueIds.get(
                `${ov.optionValue.option.name}\u0000${ov.optionValue.value}`,
              )!,
            })),
          },
        },
      });
    }
    for (const c of source.collections) {
      const last = await tx.collectionProduct.aggregate({
        where: { collectionId: c.collectionId },
        _max: { position: true },
      });
      await tx.collectionProduct.create({
        data: {
          collectionId: c.collectionId,
          productId: copy.id,
          position: (last._max.position ?? -1) + 1,
        },
      });
    }
    await audit(
      actor,
      {
        action: "product.duplicate",
        entityType: "product",
        entityId: copy.id,
        summary: `Duplicated ${source.title}`,
      },
      tx,
    );
    return { id: copy.id };
  });
}

export async function setProductStatus(
  ids: readonly string[],
  status: "DRAFT" | "ACTIVE" | "ARCHIVED",
  actor: CurrentUser,
): Promise<number> {
  checkIds(ids);
  const products = await titles(ids);
  if (status === "ACTIVE") {
    const unpriced = await db.product.findFirst({
      where: { id: { in: [...ids] }, variants: { every: { priceCents: 0 } } },
      select: { title: true },
    });
    if (unpriced)
      throw new UserFacingError(`${unpriced.title} has no price yet, so it can't be published.`);
  }
  const verb = { DRAFT: "Unpublished", ACTIVE: "Published", ARCHIVED: "Archived" }[status];
  return db.$transaction(async (tx) => {
    const { count } = await tx.product.updateMany({
      where: { id: { in: [...ids] } },
      data: { status },
    });
    await auditMany(
      actor,
      products.map((p) => ({
        action: "product.status",
        entityType: "product",
        entityId: p.id,
        summary: `${verb} ${p.title}`,
        diff: { status: [null, status] },
      })),
      tx,
    );
    return count;
  });
}

/**
 * Delete for good. Orders keep their snapshot of title, SKU and price, so
 * history is safe; carts and wishlists drop the item.
 */
export async function deleteProducts(
  ids: readonly string[],
  actor: CurrentUser,
): Promise<{ count: number; slugs: string[] }> {
  checkIds(ids);
  const products = await titles(ids);
  return db.$transaction(async (tx) => {
    const { count } = await tx.product.deleteMany({ where: { id: { in: [...ids] } } });
    await auditMany(
      actor,
      products.map((p) => ({
        action: "product.delete",
        entityType: "product",
        entityId: p.id,
        summary: `Deleted ${p.title}`,
      })),
      tx,
    );
    return { count, slugs: products.map((p) => p.slug) };
  });
}

export async function changePrices(
  ids: readonly string[],
  change: PriceChange,
  actor: CurrentUser,
): Promise<number> {
  checkIds(ids);
  return db.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: { id: { in: [...ids] } },
      select: {
        id: true,
        title: true,
        variants: {
          select: { id: true, title: true, priceCents: true, compareAtPriceCents: true },
        },
      },
    });
    const entries = [];
    for (const p of products) {
      const prices: number[] = [];
      const diff: Record<string, [unknown, unknown]> = {};
      for (const v of p.variants) {
        const price = applyPriceChange(v.priceCents, change);
        prices.push(price);
        if (price === v.priceCents) continue;
        await tx.productVariant.update({
          where: { id: v.id },
          data: {
            priceCents: price,
            compareAtPriceCents: keepCompareAt(v.compareAtPriceCents, price),
          },
        });
        diff[`price: ${v.title}`] = [v.priceCents, price];
      }
      if (prices.length) {
        await tx.product.update({
          where: { id: p.id },
          data: { priceMinCents: Math.min(...prices), priceMaxCents: Math.max(...prices) },
        });
      }
      if (Object.keys(diff).length) {
        entries.push({
          action: "product.price",
          entityType: "product",
          entityId: p.id,
          summary: `Changed prices of ${p.title}`,
          diff,
        });
      }
    }
    await auditMany(actor, entries, tx);
    return entries.length;
  });
}

export async function addToCollection(
  ids: readonly string[],
  collectionId: string,
  actor: CurrentUser,
): Promise<number> {
  checkIds(ids);
  const collection = await db.collection.findUnique({
    where: { id: collectionId },
    select: { title: true, type: true },
  });
  if (!collection) throw new UserFacingError("That collection no longer exists.");
  if (collection.type !== "MANUAL") {
    throw new UserFacingError(`${collection.title} picks its products automatically by rules.`);
  }
  return db.$transaction(async (tx) => {
    const present = new Set(
      (
        await tx.collectionProduct.findMany({
          where: { collectionId, productId: { in: [...ids] } },
          select: { productId: true },
        })
      ).map((c) => c.productId),
    );
    const toAdd = ids.filter((id) => !present.has(id));
    const last = await tx.collectionProduct.aggregate({
      where: { collectionId },
      _max: { position: true },
    });
    let position = (last._max.position ?? -1) + 1;
    await tx.collectionProduct.createMany({
      data: toAdd.map((productId) => ({ collectionId, productId, position: position++ })),
      skipDuplicates: true,
    });
    await audit(
      actor,
      {
        action: "collection.addProducts",
        entityType: "collection",
        entityId: collectionId,
        summary: `Added ${toAdd.length} product${toAdd.length === 1 ? "" : "s"} to ${collection.title}`,
      },
      tx,
    );
    return toAdd.length;
  });
}

/** Set every variant of the selected products to the same stock (a count correction). */
export async function setStockForProducts(
  ids: readonly string[],
  quantity: number,
  actor: CurrentUser,
): Promise<number> {
  checkIds(ids);
  return db.$transaction(async (tx) => {
    const variants = await tx.productVariant.findMany({
      where: { productId: { in: [...ids] } },
      orderBy: { id: "asc" }, // consistent lock order
      select: { id: true, stock: true, title: true, product: { select: { title: true } } },
    });
    let changed = 0;
    const entries = [];
    for (const v of variants) {
      if (v.stock === quantity) continue;
      const result = await applyStockAdjustment(
        tx,
        v.id,
        { mode: "set", quantity, reason: "CORRECTION" },
        { actorId: actor.id, note: "Bulk stock update" },
      );
      changed++;
      entries.push({
        action: "inventory.adjust",
        entityType: "variant",
        entityId: v.id,
        summary: `Set stock of ${v.product.title} (${v.title}) to ${quantity}`,
        diff: { stock: [result.before, result.after] as [unknown, unknown] },
      });
    }
    await auditMany(actor, entries, tx);
    return changed;
  });
}

import "server-only";

import { generateJSON } from "@tiptap/html/server";
import StarterKit from "@tiptap/starter-kit";

import { Prisma } from "@/generated/prisma/client";
import { diffFields, type AuditDiff } from "@/lib/audit/diff";
import { sanitizeRichText } from "@/lib/content/markdown";
import type { ProductInput } from "@/lib/products/editor";
import { cleanOptions, variantTitle } from "@/lib/products/variants";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

type Tx = Prisma.TransactionClient;

const AUDITED_FIELDS = [
  "title",
  "slug",
  "status",
  "publishAt",
  "categoryId",
  "tags",
  "seoTitle",
  "seoDescription",
  "lowStockThreshold",
  "allowBackorder",
  "descriptionHtml",
] as const;

export type SavedProduct = { id: string; slug: string; previousSlug: string | null };

/** Fail with field errors the editor can show next to the inputs. */
function fieldError(path: string, message: string): never {
  throw new UserFacingError(message, { [path]: message });
}

async function checkReferences(tx: Tx, input: ProductInput, productId: string | undefined) {
  const slugTaken = await tx.product.findFirst({
    where: { slug: input.slug, ...(productId ? { id: { not: productId } } : {}) },
    select: { id: true },
  });
  if (slugTaken) fieldError("slug", "Another product already uses this URL handle.");

  const skus = input.variants.map((v) => v.sku).filter((s): s is string => Boolean(s));
  if (skus.length) {
    const clashes = await tx.productVariant.findMany({
      where: {
        sku: { in: skus, mode: "insensitive" },
        ...(productId ? { productId: { not: productId } } : {}),
      },
      select: { sku: true, product: { select: { title: true } } },
    });
    if (clashes.length) {
      const clash = clashes[0]!;
      const index = input.variants.findIndex(
        (v) => v.sku?.toLowerCase() === clash.sku?.toLowerCase(),
      );
      fieldError(
        `variants.${index}.sku`,
        `SKU ${clash.sku} is already used by ${clash.product.title}.`,
      );
    }
  }

  if (
    input.categoryId &&
    !(await tx.category.findUnique({ where: { id: input.categoryId }, select: { id: true } }))
  ) {
    fieldError("categoryId", "That category no longer exists.");
  }
  if (input.collectionIds.length) {
    const found = await tx.collection.count({
      where: { id: { in: input.collectionIds }, type: "MANUAL" },
    });
    if (found !== new Set(input.collectionIds).size)
      fieldError("collectionIds", "Pick manual collections only.");
  }
  if (input.images.length) {
    const found = await tx.mediaAsset.count({
      where: { id: { in: input.images.map((i) => i.mediaId) } },
    });
    if (found !== input.images.length)
      fieldError("images", "An image is missing; upload it again.");
  }
}

/**
 * Create or update a product with its options, variants, images and manual
 * collections in one transaction. Stock of existing variants isn't touched
 * here: it changes only through inventory adjustments (so every change has a
 * reason in the history) and orders.
 */
export async function saveProduct(input: ProductInput, actor: CurrentUser): Promise<SavedProduct> {
  const options = cleanOptions(input.options);
  const descriptionHtml = sanitizeRichText(input.descriptionHtml);
  const description = descriptionHtml
    ? (generateJSON(descriptionHtml, [StarterKit]) as Prisma.InputJsonValue)
    : Prisma.DbNull;

  return db.$transaction(async (tx) => {
    const existing = input.id
      ? await tx.product.findUnique({
          where: { id: input.id },
          include: { variants: { select: { id: true, title: true, priceCents: true, sku: true } } },
        })
      : null;
    if (input.id && !existing)
      throw new UserFacingError("This product was deleted. Reload the page.");
    await checkReferences(tx, input, existing?.id);

    const existingIds = new Set(existing?.variants.map((v) => v.id) ?? []);
    for (const [i, v] of input.variants.entries()) {
      if (v.id && !existingIds.has(v.id))
        fieldError(`variants.${i}`, "This variant was removed elsewhere. Reload the page.");
    }

    const prices = input.variants.map((v) => v.priceCents);
    const fields = {
      title: input.title,
      slug: input.slug,
      description,
      descriptionHtml: descriptionHtml || null,
      status: input.status,
      publishAt: input.publishAt ? new Date(input.publishAt) : null,
      categoryId: input.categoryId,
      tags: input.tags,
      seoTitle: input.seoTitle,
      seoDescription: input.seoDescription,
      lowStockThreshold: input.lowStockThreshold,
      allowBackorder: input.allowBackorder,
      priceMinCents: Math.min(...prices),
      priceMaxCents: Math.max(...prices),
    };
    const product = existing
      ? await tx.product.update({ where: { id: existing.id }, data: fields })
      : await tx.product.create({ data: fields });
    const productId = product.id;

    // Options: rebuilt from scratch (their links to variants are rebuilt below).
    await tx.productOption.deleteMany({ where: { productId } });
    const valueIds = new Map<string, string>(); // "name\0value" → option value id
    for (const [position, option] of options.entries()) {
      const created = await tx.productOption.create({
        data: {
          productId,
          name: option.name,
          position,
          values: { create: option.values.map((value, i) => ({ value, position: i })) },
        },
        include: { values: true },
      });
      for (const v of created.values) valueIds.set(`${option.name}\u0000${v.value}`, v.id);
    }

    // Images: keep rows for media that stay (variants keep pointing at them).
    const currentImages = await tx.productImage.findMany({
      where: { productId },
      select: { id: true, mediaId: true },
    });
    const keepMedia = new Set(input.images.map((i) => i.mediaId));
    await tx.productImage.deleteMany({
      where: { productId, mediaId: { notIn: [...keepMedia] } },
    });
    const imageIds = new Map(
      currentImages.filter((i) => keepMedia.has(i.mediaId)).map((i) => [i.mediaId, i.id]),
    );
    for (const [position, image] of input.images.entries()) {
      const id = imageIds.get(image.mediaId);
      if (id) {
        await tx.productImage.update({ where: { id }, data: { position, alt: image.alt } });
      } else {
        const created = await tx.productImage.create({
          data: { productId, mediaId: image.mediaId, position, alt: image.alt },
        });
        imageIds.set(image.mediaId, created.id);
      }
    }

    // Variants. Clear SKUs first so two variants can swap SKUs without
    // tripping the unique index halfway through.
    const keepIds = input.variants.map((v) => v.id).filter((id): id is string => Boolean(id));
    await tx.productVariant.deleteMany({ where: { productId, id: { notIn: keepIds } } });
    await tx.productVariant.updateMany({ where: { productId }, data: { sku: null } });

    for (const [position, v] of input.variants.entries()) {
      const data = {
        title: variantTitle(options, v.optionValues),
        sku: v.sku,
        barcode: v.barcode,
        priceCents: v.priceCents,
        compareAtPriceCents: v.compareAtPriceCents,
        costCents: v.costCents,
        weightGrams: v.weightGrams,
        position,
        isDefault: options.length === 0,
        imageId: v.imageMediaId ? (imageIds.get(v.imageMediaId) ?? null) : null,
      };
      let variantId: string;
      if (v.id) {
        await tx.productVariant.update({ where: { id: v.id }, data });
        variantId = v.id;
      } else {
        const created = await tx.productVariant.create({
          data: { ...data, productId, stock: v.stock },
        });
        variantId = created.id;
        if (v.stock > 0) {
          await tx.inventoryMovement.create({
            data: {
              variantId,
              delta: v.stock,
              stockAfter: v.stock,
              reason: "INITIAL",
              actorId: actor.id,
            },
          });
        }
      }
      const links = options.map((o) => valueIds.get(`${o.name}\u0000${v.optionValues[o.name]}`)!);
      if (links.length) {
        await tx.variantOptionValue.createMany({
          data: links.map((optionValueId) => ({ variantId, optionValueId })),
        });
      }
    }

    // Manual collections: add to the end of new ones, leave positions in the rest.
    const currentCollections = await tx.collectionProduct.findMany({
      where: { productId, collection: { type: "MANUAL" } },
      select: { collectionId: true },
    });
    const wanted = new Set(input.collectionIds);
    const current = new Set(currentCollections.map((c) => c.collectionId));
    await tx.collectionProduct.deleteMany({
      where: { productId, collectionId: { in: [...current].filter((id) => !wanted.has(id)) } },
    });
    for (const collectionId of wanted) {
      if (current.has(collectionId)) continue;
      const last = await tx.collectionProduct.aggregate({
        where: { collectionId },
        _max: { position: true },
      });
      await tx.collectionProduct.create({
        data: { collectionId, productId, position: (last._max.position ?? -1) + 1 },
      });
    }

    // Audit: product fields + price changes per variant.
    if (existing) {
      // Compare the HTML, not the derived Tiptap JSON.
      const diff: AuditDiff =
        diffFields(
          existing as Record<string, unknown>,
          { ...fields, description: undefined },
          AUDITED_FIELDS,
        ) ?? {};
      const before = new Map(existing.variants.map((v) => [v.id, v]));
      for (const v of input.variants) {
        const old = v.id ? before.get(v.id) : undefined;
        if (old && old.priceCents !== v.priceCents)
          diff[`price: ${old.title}`] = [old.priceCents, v.priceCents];
      }
      const added = input.variants.filter((v) => !v.id).length;
      const removed = existing.variants.length - keepIds.length;
      if (added || removed) diff.variants = [existing.variants.length, input.variants.length];
      const changed = Object.keys(diff);
      await audit(
        actor,
        {
          action: "product.update",
          entityType: "product",
          entityId: productId,
          summary: changed.length
            ? `Updated ${product.title} (${changed.slice(0, 6).join(", ")}${changed.length > 6 ? ", …" : ""})`
            : `Saved ${product.title} (images or options)`,
          diff: changed.length ? diff : null,
        },
        tx,
      );
    } else {
      await audit(
        actor,
        {
          action: "product.create",
          entityType: "product",
          entityId: productId,
          summary: `Created ${product.title} with ${input.variants.length} variant${input.variants.length === 1 ? "" : "s"}`,
        },
        tx,
      );
    }

    return {
      id: productId,
      slug: product.slug,
      previousSlug: existing && existing.slug !== product.slug ? existing.slug : null,
    };
  });
}

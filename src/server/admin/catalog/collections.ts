import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { diffFields } from "@/lib/audit/diff";
import type { ValidCollectionInput } from "@/lib/catalog/admin";
import { flattenTree } from "@/lib/catalog/categories";
import { parseCollectionRules, type CollectionRules } from "@/lib/catalog/collection-rules";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { getCategoryTree } from "@/server/catalog/queries";
import { rulesWhere, visibleProductWhere } from "@/server/catalog/where";
import { db } from "@/server/db";

type Tx = Prisma.TransactionClient;

async function automaticWhere(rules: CollectionRules): Promise<Prisma.ProductWhereInput> {
  const bySlug = new Map(flattenTree(await getCategoryTree()).map((n) => [n.slug, n]));
  return rulesWhere(rules, bySlug);
}

/** How many products a collection holds, and how many of those shoppers can see. */
async function collectionCounts(c: { id: string; type: string; rules: unknown }, now: Date) {
  if (c.type === "MANUAL") {
    const [total, visible] = await Promise.all([
      db.collectionProduct.count({ where: { collectionId: c.id } }),
      db.collectionProduct.count({
        where: { collectionId: c.id, product: visibleProductWhere(now) },
      }),
    ]);
    return { total, visible };
  }
  const rules = parseCollectionRules(c.rules);
  if (!rules) return { total: 0, visible: 0 };
  const where = await automaticWhere(rules);
  const [total, visible] = await Promise.all([
    db.product.count({ where: { AND: [where, { status: { not: "ARCHIVED" } }] } }),
    db.product.count({ where: { AND: [where, visibleProductWhere(now)] } }),
  ]);
  return { total, visible };
}

export async function listCollections() {
  const now = new Date();
  const rows = await db.collection.findMany({
    orderBy: { title: "asc" },
    select: {
      id: true,
      title: true,
      slug: true,
      type: true,
      rules: true,
      imageUrl: true,
      isPublished: true,
      homePosition: true,
    },
  });
  return Promise.all(rows.map(async (r) => ({ ...r, counts: await collectionCounts(r, now) })));
}

export async function getAdminCollection(id: string) {
  const collection = await db.collection.findUnique({
    where: { id },
    include: {
      products: {
        orderBy: [{ position: "asc" }, { productId: "asc" }],
        select: {
          product: {
            select: {
              id: true,
              title: true,
              status: true,
              images: {
                orderBy: { position: "asc" },
                take: 1,
                select: { media: { select: { url: true } } },
              },
            },
          },
        },
      },
    },
  });
  if (!collection) return null;
  return {
    ...collection,
    rules: parseCollectionRules(collection.rules),
    products: collection.products.map(({ product }) => ({
      id: product.id,
      title: product.title,
      status: product.status,
      imageUrl: product.images[0]?.media.url ?? null,
    })),
  };
}

/** Admin preview for automatic rules: how many match, and the first few. */
export async function previewCollectionRules(rules: CollectionRules) {
  const now = new Date();
  const where = await automaticWhere(rules);
  const notArchived = { AND: [where, { status: { not: "ARCHIVED" as const } }] };
  const [total, visible, sample] = await Promise.all([
    db.product.count({ where: notArchived }),
    db.product.count({ where: { AND: [where, visibleProductWhere(now)] } }),
    db.product.findMany({
      where: notArchived,
      orderBy: { title: "asc" },
      take: 8,
      select: { id: true, title: true, status: true },
    }),
  ]);
  return { total, visible, sample };
}

/** Product picker for manual collections: by title or SKU. */
export async function searchCollectionProducts(q: string) {
  const text = q.trim();
  if (text.length < 2) return [];
  return db.product.findMany({
    where: {
      status: { not: "ARCHIVED" },
      OR: [
        { title: { contains: text, mode: "insensitive" } },
        { variants: { some: { sku: { contains: text, mode: "insensitive" } } } },
      ],
    },
    orderBy: { title: "asc" },
    take: 20,
    select: {
      id: true,
      title: true,
      status: true,
      images: {
        orderBy: { position: "asc" },
        take: 1,
        select: { media: { select: { url: true } } },
      },
    },
  });
}

async function nextHomePosition(tx: Tx) {
  const last = await tx.collection.aggregate({ _max: { homePosition: true } });
  return (last._max.homePosition ?? -1) + 1;
}

const AUDITED = [
  "title",
  "slug",
  "description",
  "imageUrl",
  "seoTitle",
  "seoDescription",
  "isPublished",
  "type",
  "sortOrder",
  "rules",
  "onHome",
  "products",
] as const;

export async function saveCollection(input: ValidCollectionInput, actor: CurrentUser) {
  if (input.productIds.length) {
    const found = await db.product.count({ where: { id: { in: input.productIds } } });
    if (found !== input.productIds.length) {
      throw new UserFacingError("Some chosen products no longer exist. Reload and try again.");
    }
  }
  const data = {
    title: input.title,
    slug: input.slug,
    description: input.description,
    imageUrl: input.imageUrl,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    isPublished: input.isPublished,
    type: input.type,
    sortOrder: input.sortOrder,
    rules: input.rules ?? Prisma.DbNull,
  };
  try {
    return await db.$transaction(async (tx) => {
      const before = input.id
        ? await tx.collection.findUnique({
            where: { id: input.id },
            include: { products: { orderBy: { position: "asc" }, select: { productId: true } } },
          })
        : null;
      if (input.id && !before) throw new UserFacingError("That collection no longer exists.");

      // Keep its place on the home page; join at the end; or leave.
      const homePosition = input.showOnHome
        ? (before?.homePosition ?? (await nextHomePosition(tx)))
        : null;
      const saved = before
        ? await tx.collection.update({ where: { id: before.id }, data: { ...data, homePosition } })
        : await tx.collection.create({ data: { ...data, homePosition } });

      await tx.collectionProduct.deleteMany({ where: { collectionId: saved.id } });
      if (input.productIds.length) {
        await tx.collectionProduct.createMany({
          data: input.productIds.map((productId, position) => ({
            collectionId: saved.id,
            productId,
            position,
          })),
        });
      }

      const diff = before
        ? diffFields(
            {
              ...before,
              rules: before.rules ?? null,
              onHome: before.homePosition !== null,
              products: before.products.map((p) => p.productId),
            },
            {
              ...data,
              rules: input.rules,
              onHome: input.showOnHome,
              products: input.productIds,
            },
            AUDITED,
          )
        : null;
      await audit(
        actor,
        {
          action: before ? "collection.update" : "collection.create",
          entityType: "collection",
          entityId: saved.id,
          summary: before
            ? `Updated collection ${saved.title}${diff ? ` (${Object.keys(diff).join(", ")})` : ""}`
            : `Created collection ${saved.title}`,
          diff,
        },
        tx,
      );
      return {
        id: saved.id,
        slugs: [...new Set([before?.slug, saved.slug].filter(Boolean))] as string[],
      };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new UserFacingError("That URL handle is taken.", {
        slug: "Another collection uses this handle.",
      });
    }
    throw error;
  }
}

export async function deleteCollection(id: string, actor: CurrentUser) {
  return db.$transaction(async (tx) => {
    const collection = await tx.collection.findUnique({
      where: { id },
      select: { title: true, slug: true, _count: { select: { discounts: true } } },
    });
    if (!collection) throw new UserFacingError("That collection no longer exists.");
    if (collection._count.discounts > 0) {
      throw new UserFacingError(
        "A discount applies to this collection. Change or delete that discount first.",
      );
    }
    await tx.collection.delete({ where: { id } });
    await audit(
      actor,
      {
        action: "collection.delete",
        entityType: "collection",
        entityId: id,
        summary: `Deleted collection ${collection.title}`,
      },
      tx,
    );
    return collection.slug;
  });
}

export function listHomeCollections() {
  return db.collection.findMany({
    where: { homePosition: { not: null } },
    orderBy: { homePosition: "asc" },
    select: { id: true, title: true, isPublished: true },
  });
}

/** Set the home page order: `ids` are exactly the featured collections, in order. */
export async function setHomeCollectionOrder(ids: string[], actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const featured = await tx.collection.findMany({
      where: { homePosition: { not: null } },
      select: { id: true },
    });
    const current = new Set(featured.map((f) => f.id));
    if (ids.length !== current.size || ids.some((id) => !current.has(id))) {
      throw new UserFacingError("The home page collections changed. Reload and try again.");
    }
    for (const [homePosition, id] of ids.entries()) {
      await tx.collection.update({ where: { id }, data: { homePosition } });
    }
    await audit(
      actor,
      {
        action: "collection.home-order",
        entityType: "collection",
        summary: "Reordered the collections on the home page",
      },
      tx,
    );
  });
}

import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import type { Prisma } from "@/generated/prisma/client";
import { buildCategoryTree, flattenTree } from "@/lib/catalog/categories";
import { parseCollectionRules } from "@/lib/catalog/collection-rules";
import { PAGE_SIZE } from "@/lib/catalog/listing-params";
import { pageCount } from "@/lib/catalog/pagination";
import { db } from "@/server/db";

import type {
  CategoryNode,
  Facets,
  ImageData,
  ListingQuery,
  ListingResult,
  ListingScope,
  ProductCardData,
} from "./types";
import {
  attributesWhere,
  descendantIds,
  priceWhere,
  rulesWhere,
  toPrefixTsQuery,
  visibleProductWhere,
} from "./where";

/**
 * Cached catalog reads. Everything here is shared between shoppers (no
 * cookies, no user data) and returns plain serializable objects. Admin
 * mutations invalidate with updateTag(CATALOG_TAG) (Phase 5).
 *
 * Lifetimes are short ("minutes") so scheduled products appear on time and
 * stock badges stay fresh; checkout always re-reads stock from the DB.
 */
export const CATALOG_TAG = "catalog";
export const CONTENT_TAG = "content";

const SEARCH_LIMIT = 500;

// ───────────────────────── Shapes ─────────────────────────

const imageSelect = {
  id: true,
  alt: true,
  media: { select: { url: true, width: true, height: true, alt: true } },
} satisfies Prisma.ProductImageSelect;

type ImageRow = Prisma.ProductImageGetPayload<{ select: typeof imageSelect }>;

function toImage(row: ImageRow | undefined, fallbackAlt: string): ImageData | null {
  if (!row) return null;
  return {
    url: row.media.url,
    alt: row.alt ?? row.media.alt ?? fallbackAlt,
    width: row.media.width,
    height: row.media.height,
  };
}

const pricedVariantSelect = {
  priceCents: true,
  compareAtPriceCents: true,
  stock: true,
  prices: { select: { currency: true, priceCents: true, compareAtPriceCents: true } },
} satisfies Prisma.ProductVariantSelect;

const cardSelect = {
  id: true,
  slug: true,
  title: true,
  allowBackorder: true,
  ratingAvg: true,
  ratingCount: true,
  createdAt: true,
  images: { orderBy: { position: "asc" }, take: 2, select: imageSelect },
  variants: { orderBy: { position: "asc" }, select: pricedVariantSelect },
} satisfies Prisma.ProductSelect;

type CardRow = Prisma.ProductGetPayload<{ select: typeof cardSelect }>;

function toCard(row: CardRow): ProductCardData {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    image: toImage(row.images[0], row.title),
    hoverImage: toImage(row.images[1], row.title),
    variants: row.variants,
    allowBackorder: row.allowBackorder,
    ratingAvg: row.ratingAvg,
    ratingCount: row.ratingCount,
    createdAt: row.createdAt,
  };
}

// ───────────────────────── Categories & collections ─────────────────────────

export async function getCategoryTree(): Promise<CategoryNode[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const rows = await db.category.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      imageUrl: true,
      seoTitle: true,
      seoDescription: true,
      parentId: true,
      position: true,
    },
  });
  return buildCategoryTree(rows);
}

export async function getCollectionBySlug(slug: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return db.collection.findFirst({
    where: { slug, isPublished: true },
    select: {
      id: true,
      title: true,
      slug: true,
      description: true,
      imageUrl: true,
      seoTitle: true,
      seoDescription: true,
    },
  });
}

// ───────────────────────── Listings ─────────────────────────

async function searchProductIds(text: string): Promise<string[]> {
  const tsQuery = toPrefixTsQuery(text);
  if (!tsQuery) return [];
  // Full-text match (ranked) plus trigram similarity on the title to tolerate typos.
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT "id"
    FROM "Product"
    WHERE "searchVector" @@ to_tsquery('simple', ${tsQuery})
       OR similarity("title", ${text}) > 0.3
    ORDER BY ts_rank("searchVector", to_tsquery('simple', ${tsQuery})) DESC,
             similarity("title", ${text}) DESC,
             "id" ASC
    LIMIT ${SEARCH_LIMIT}`;
  return rows.map((r) => r.id);
}

type ResolvedScope = {
  where: Prisma.ProductWhereInput;
  /** Ranked ids for search scopes. */
  rankedIds?: string[];
  manualCollectionId?: string;
  collectionSort?: string;
};

async function resolveScope(scope: ListingScope): Promise<ResolvedScope | null> {
  switch (scope.type) {
    case "all":
      return { where: {} };
    case "category": {
      const node = flattenTree(await getCategoryTree()).find((n) => n.id === scope.categoryId);
      return node ? { where: { categoryId: { in: descendantIds(node) } } } : null;
    }
    case "collection": {
      const collection = await db.collection.findUnique({
        where: { id: scope.collectionId },
        select: { id: true, type: true, rules: true, sortOrder: true },
      });
      if (!collection) return null;
      if (collection.type === "MANUAL") {
        return {
          where: { collections: { some: { collectionId: collection.id } } },
          manualCollectionId: collection.id,
          collectionSort: collection.sortOrder,
        };
      }
      const rules = parseCollectionRules(collection.rules);
      if (!rules) return null;
      const bySlug = new Map(flattenTree(await getCategoryTree()).map((n) => [n.slug, n]));
      return { where: rulesWhere(rules, bySlug), collectionSort: collection.sortOrder };
    }
    case "search": {
      const rankedIds = await searchProductIds(scope.q);
      return { where: { id: { in: rankedIds } }, rankedIds };
    }
  }
}

type OrderKey = "best-selling" | "newest" | "price-asc" | "price-desc" | "title";

/** How a collection's own default sort (Collection.sortOrder) maps to an ordering. */
const COLLECTION_SORT: Record<string, OrderKey> = {
  BEST_SELLING: "best-selling",
  NEWEST: "newest",
  PRICE_ASC: "price-asc",
  PRICE_DESC: "price-desc",
  TITLE_ASC: "title",
};

function orderByFor(
  sort: ListingQuery["sort"],
  collectionSort?: string,
): Prisma.ProductOrderByWithRelationInput[] {
  const key: OrderKey =
    sort === "featured" || sort === "relevance"
      ? (collectionSort && COLLECTION_SORT[collectionSort]) || "best-selling"
      : sort;
  const tieBreak: Prisma.ProductOrderByWithRelationInput = { id: "asc" };
  switch (key) {
    case "newest":
      return [{ createdAt: "desc" }, tieBreak];
    case "price-asc":
      return [{ priceMinCents: "asc" }, tieBreak];
    case "price-desc":
      return [{ priceMinCents: "desc" }, tieBreak];
    case "title":
      return [{ title: "asc" }, tieBreak];
    case "best-selling":
      return [{ unitsSold: "desc" }, { createdAt: "desc" }, tieBreak];
  }
}

export async function listProducts(
  query: ListingQuery & { pageSize?: number },
): Promise<ListingResult> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("minutes");

  const pageSize = query.pageSize ?? PAGE_SIZE;
  const empty: ListingResult = { items: [], total: 0, page: 1, pageCount: 1 };
  const scope = await resolveScope(query.scope);
  if (!scope) return empty;

  const where: Prisma.ProductWhereInput = {
    AND: [
      visibleProductWhere(new Date()),
      scope.where,
      priceWhere(query.priceBaseMin, query.priceBaseMax),
      attributesWhere(query.attributes),
    ],
  };

  const total = await db.product.count({ where });
  const pages = pageCount(total, pageSize);
  const page = Math.min(query.page, pages);
  const skip = (page - 1) * pageSize;

  // Relevance: order by the search rank, which the DB can't express in Prisma.
  if (scope.rankedIds && query.sort === "relevance") {
    const matching = await db.product.findMany({ where, select: { id: true } });
    const matchingIds = new Set(matching.map((m) => m.id));
    const pageIds = scope.rankedIds
      .filter((id) => matchingIds.has(id))
      .slice(skip, skip + pageSize);
    const rows = await db.product.findMany({ where: { id: { in: pageIds } }, select: cardSelect });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return {
      items: pageIds.flatMap((id) => (byId.has(id) ? [toCard(byId.get(id)!)] : [])),
      total,
      page,
      pageCount: pages,
    };
  }

  // Manual collections in "featured" order follow the merchant's drag-and-drop order.
  if (scope.manualCollectionId && query.sort === "featured" && scope.collectionSort === "MANUAL") {
    const rows = await db.collectionProduct.findMany({
      where: { collectionId: scope.manualCollectionId, product: where },
      orderBy: [{ position: "asc" }, { productId: "asc" }],
      skip,
      take: pageSize,
      select: { product: { select: cardSelect } },
    });
    return { items: rows.map((r) => toCard(r.product)), total, page, pageCount: pages };
  }

  const rows = await db.product.findMany({
    where,
    orderBy: orderByFor(query.sort, scope.collectionSort),
    skip,
    take: pageSize,
    select: cardSelect,
  });
  return { items: rows.map(toCard), total, page, pageCount: pages };
}

/** Filter options for a listing, computed over the whole scope (not the current filters). */
export async function getFacets(scope: ListingScope): Promise<Facets> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("minutes");

  const resolved = await resolveScope(scope);
  if (!resolved) return { attributes: [], priceBase: null };
  const productWhere: Prisma.ProductWhereInput = {
    AND: [visibleProductWhere(new Date()), resolved.where],
  };

  const [values, price] = await Promise.all([
    db.productOptionValue.findMany({
      where: { option: { product: productWhere }, variants: { some: {} } },
      select: { value: true, position: true, option: { select: { name: true, productId: true } } },
    }),
    db.product.aggregate({
      where: productWhere,
      _min: { priceMinCents: true },
      _max: { priceMaxCents: true },
    }),
  ]);

  const options = new Map<
    string,
    {
      name: string;
      values: Map<string, { label: string; products: Set<string>; position: number }>;
    }
  >();
  for (const row of values) {
    const key = row.option.name.toLowerCase();
    const option = options.get(key) ?? { name: row.option.name, values: new Map() };
    const valueKey = row.value.toLowerCase();
    const entry = option.values.get(valueKey) ?? {
      label: row.value,
      products: new Set(),
      position: row.position,
    };
    entry.products.add(row.option.productId);
    entry.position = Math.min(entry.position, row.position);
    option.values.set(valueKey, entry);
    options.set(key, option);
  }

  return {
    attributes: [...options.entries()]
      .filter(([, o]) => o.values.size > 1)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, o]) => ({
        key,
        name: o.name,
        values: [...o.values.entries()]
          .sort(([, a], [, b]) => a.position - b.position || a.label.localeCompare(b.label))
          .map(([value, v]) => ({ value, label: v.label, count: v.products.size })),
      })),
    priceBase:
      price._min.priceMinCents !== null && price._max.priceMaxCents !== null
        ? { min: price._min.priceMinCents, max: price._max.priceMaxCents }
        : null,
  };
}

// ───────────────────────── Product detail ─────────────────────────

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProductBySlug>>>;

export async function getProductBySlug(slug: string) {
  "use cache";
  cacheTag(CATALOG_TAG, `product:${slug}`);
  cacheLife("minutes");

  const row = await db.product.findFirst({
    where: { slug, ...visibleProductWhere(new Date()) },
    select: {
      id: true,
      slug: true,
      title: true,
      descriptionHtml: true,
      seoTitle: true,
      seoDescription: true,
      tags: true,
      allowBackorder: true,
      lowStockThreshold: true,
      ratingAvg: true,
      ratingCount: true,
      categoryId: true,
      images: { orderBy: { position: "asc" }, select: imageSelect },
      options: {
        orderBy: { position: "asc" },
        select: { name: true, values: { orderBy: { position: "asc" }, select: { value: true } } },
      },
      variants: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          title: true,
          sku: true,
          imageId: true,
          ...pricedVariantSelect,
          optionValues: {
            select: {
              optionValue: { select: { value: true, option: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  if (!row) return null;

  return {
    ...row,
    images: row.images.map((img) => ({ id: img.id, ...toImage(img, row.title)! })),
    options: row.options.map((o) => ({ name: o.name, values: o.values.map((v) => v.value) })),
    variants: row.variants.map(({ optionValues, ...v }) => ({
      ...v,
      options: Object.fromEntries(
        optionValues.map((ov) => [ov.optionValue.option.name, ov.optionValue.value]),
      ),
    })),
  };
}

export async function getProductReviews(productId: string) {
  "use cache";
  cacheTag(CATALOG_TAG, `reviews:${productId}`);
  cacheLife("minutes");

  const [reviews, grouped] = await Promise.all([
    db.review.findMany({
      where: { productId, status: "APPROVED" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        authorName: true,
        rating: true,
        title: true,
        body: true,
        isVerifiedPurchase: true,
        reply: true,
        createdAt: true,
      },
    }),
    db.review.groupBy({ by: ["rating"], where: { productId, status: "APPROVED" }, _count: true }),
  ]);
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: grouped.find((g) => g.rating === stars)?._count ?? 0,
  }));
  const count = distribution.reduce((sum, d) => sum + d.count, 0);
  const average = count
    ? distribution.reduce((sum, d) => sum + d.stars * d.count, 0) / count
    : null;
  return { reviews, distribution, count, average };
}

/** Same category first, then products sharing tags, then best sellers. */
export async function getRelatedProducts(
  productId: string,
  categoryId: string | null,
  tags: string[],
  limit = 4,
): Promise<ProductCardData[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const visible = visibleProductWhere(new Date());
  const notThis = { id: { not: productId } };
  const picked: CardRow[] = [];
  const take = async (where: Prisma.ProductWhereInput) => {
    if (picked.length >= limit) return;
    const rows = await db.product.findMany({
      where: { AND: [visible, notThis, where, { id: { notIn: picked.map((p) => p.id) } }] },
      orderBy: [{ unitsSold: "desc" }, { id: "asc" }],
      take: limit - picked.length,
      select: cardSelect,
    });
    picked.push(...rows);
  };
  if (categoryId) await take({ categoryId });
  if (tags.length > 0) await take({ tags: { hasSome: tags } });
  await take({});
  return picked.map(toCard);
}

// ───────────────────────── Home & content ─────────────────────────

export async function getBestSellers(limit = 8): Promise<ProductCardData[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const rows = await db.product.findMany({
    where: visibleProductWhere(new Date()),
    orderBy: [{ unitsSold: "desc" }, { id: "asc" }],
    take: limit,
    select: cardSelect,
  });
  return rows.map(toCard);
}

export async function getHomeCollections(productsPerCollection = 4) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const collections = await db.collection.findMany({
    where: { isPublished: true, homePosition: { not: null } },
    orderBy: { homePosition: "asc" },
    select: { id: true, title: true, slug: true, description: true, imageUrl: true },
  });
  return Promise.all(
    collections.map(async (collection) => {
      const listing = await listProducts({
        scope: { type: "collection", collectionId: collection.id },
        sort: "featured",
        page: 1,
        attributes: {},
        pageSize: productsPerCollection,
      });
      return { ...collection, products: listing.items };
    }),
  );
}

export async function getActiveBanners(placement: "hero" | "promo") {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("minutes");
  const now = new Date();
  return db.banner.findMany({
    where: {
      placement,
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    },
    orderBy: { position: "asc" },
    select: {
      id: true,
      title: true,
      subtitle: true,
      ctaLabel: true,
      ctaHref: true,
      imageUrl: true,
      mobileImageUrl: true,
    },
  });
}

export type MenuLink = { id: string; label: string; href: string; children: MenuLink[] };

export async function getMenu(location: "HEADER" | "FOOTER"): Promise<MenuLink[]> {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("hours");
  const items = await db.menuItem.findMany({
    where: { location },
    orderBy: [{ position: "asc" }, { label: "asc" }],
    select: { id: true, label: true, href: true, parentId: true },
  });
  const build = (parentId: string | null): MenuLink[] =>
    items
      .filter((i) => i.parentId === parentId)
      .map((i) => ({ id: i.id, label: i.label, href: i.href, children: build(i.id) }));
  return build(null);
}

export async function getPage(slug: string) {
  "use cache";
  cacheTag(CONTENT_TAG, `page:${slug}`);
  cacheLife("hours");
  return db.page.findFirst({
    where: { slug, isPublished: true },
    select: {
      slug: true,
      title: true,
      contentHtml: true,
      seoTitle: true,
      seoDescription: true,
      updatedAt: true,
    },
  });
}

/** Cards for specific products (e.g. a wishlist), in the given order. Hidden products are skipped. */
export async function getProductCardsByIds(ids: readonly string[]): Promise<ProductCardData[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("minutes");
  if (ids.length === 0) return [];
  const rows = await db.product.findMany({
    where: { id: { in: [...ids] }, ...visibleProductWhere(new Date()) },
    select: cardSelect,
  });
  const byId = new Map(rows.map((row) => [row.id, toCard(row)]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

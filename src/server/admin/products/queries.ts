import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ADMIN_PAGE_SIZE, type TableParams } from "@/lib/admin/table-params";
import { buildCategoryTree, flattenTree } from "@/lib/catalog/categories";
import type { OptionInput, VariantDraft } from "@/lib/products/variants";
import { db } from "@/server/db";

// ───────────────────────── Product table ─────────────────────────

export const PRODUCT_SORTS = ["updated", "created", "title", "price", "sold"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];
export const PRODUCT_FILTERS = {
  status: ["DRAFT", "ACTIVE", "ARCHIVED", "SCHEDULED"],
  stock: ["low", "out"],
  category: "any",
} as const;
export type ProductFilter = keyof typeof PRODUCT_FILTERS;
export type ProductTableParams = TableParams<ProductSort, ProductFilter>;

export type ProductRow = {
  id: string;
  title: string;
  slug: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  publishAt: Date | null;
  category: string | null;
  imageUrl: string | null;
  variantCount: number;
  totalStock: number;
  lowStock: boolean;
  priceMinCents: number;
  priceMaxCents: number;
  unitsSold: number;
  updatedAt: Date;
};

/** Product ids with at least one variant at or under the product's low-stock threshold (but not out). */
async function lowStockProductIds(): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT p.id FROM "Product" p
    JOIN "ProductVariant" v ON v."productId" = p.id
    WHERE v.stock > 0 AND v.stock <= p."lowStockThreshold"`;
  return rows.map((r) => r.id);
}

export async function productWhere(
  params: Pick<ProductTableParams, "q" | "filters">,
): Promise<Prisma.ProductWhereInput> {
  const and: Prisma.ProductWhereInput[] = [];
  const q = params.q;
  if (q) {
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { slug: { contains: q.toLowerCase() } },
        { tags: { has: q } },
        { variants: { some: { sku: { contains: q, mode: "insensitive" } } } },
      ],
    });
  }
  const { status, stock, category } = params.filters;
  if (status === "SCHEDULED") and.push({ status: "ACTIVE", publishAt: { gt: new Date() } });
  else if (status) and.push({ status: status as "DRAFT" | "ACTIVE" | "ARCHIVED" });
  if (stock === "out") and.push({ variants: { none: { stock: { gt: 0 } } } });
  if (stock === "low") and.push({ id: { in: await lowStockProductIds() } });
  if (category === "none") and.push({ categoryId: null });
  else if (category) and.push({ categoryId: category });
  return and.length ? { AND: and } : {};
}

function productOrderBy(params: ProductTableParams): Prisma.ProductOrderByWithRelationInput[] {
  const dir = params.dir;
  const by: Record<ProductSort, Prisma.ProductOrderByWithRelationInput> = {
    updated: { updatedAt: dir },
    created: { createdAt: dir },
    title: { title: dir },
    price: { priceMinCents: dir },
    sold: { unitsSold: dir },
  };
  return [by[params.sort], { id: "asc" }];
}

export async function listProducts(
  params: ProductTableParams,
): Promise<{ rows: ProductRow[]; total: number }> {
  const where = await productWhere(params);
  const [total, products] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: productOrderBy(params),
      skip: (params.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        publishAt: true,
        lowStockThreshold: true,
        priceMinCents: true,
        priceMaxCents: true,
        unitsSold: true,
        updatedAt: true,
        category: { select: { name: true } },
        images: {
          orderBy: { position: "asc" },
          take: 1,
          select: { media: { select: { url: true } } },
        },
        variants: { select: { stock: true } },
      },
    }),
  ]);
  return {
    total,
    rows: products.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      status: p.status,
      publishAt: p.publishAt,
      category: p.category?.name ?? null,
      imageUrl: p.images[0]?.media.url ?? null,
      variantCount: p.variants.length,
      totalStock: p.variants.reduce((n, v) => n + Math.max(v.stock, 0), 0),
      lowStock: p.variants.some((v) => v.stock <= p.lowStockThreshold),
      priceMinCents: p.priceMinCents,
      priceMaxCents: p.priceMaxCents,
      unitsSold: p.unitsSold,
      updatedAt: p.updatedAt,
    })),
  };
}

// ───────────────────────── Lookups for forms ─────────────────────────

export type CategoryOption = { id: string; label: string; depth: number };

/** Categories as an indented list ("Home › Kitchen"). */
export async function getCategoryOptions(): Promise<CategoryOption[]> {
  const rows = await db.category.findMany({
    select: { id: true, name: true, slug: true, parentId: true, position: true },
  });
  return flattenTree(buildCategoryTree(rows)).map((c) => ({
    id: c.id,
    label: c.name,
    depth: Math.max(0, c.path.length - 1),
  }));
}

export type CollectionOption = { id: string; title: string };

/** Manual collections (automatic ones pick products by their rules). */
export async function getManualCollections(): Promise<CollectionOption[]> {
  return db.collection.findMany({
    where: { type: "MANUAL" },
    orderBy: { title: "asc" },
    select: { id: true, title: true },
  });
}

// ───────────────────────── Product editor ─────────────────────────

export type EditorImage = {
  mediaId: string;
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
};

export type ProductEditorData = {
  id: string;
  title: string;
  slug: string;
  descriptionHtml: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  publishAt: string | null;
  categoryId: string | null;
  collectionIds: string[];
  tags: string[];
  seoTitle: string;
  seoDescription: string;
  lowStockThreshold: number;
  allowBackorder: boolean;
  options: OptionInput[];
  variants: (VariantDraft & { id: string; title: string })[];
  images: EditorImage[];
  createdAt: string;
  updatedAt: string;
  unitsSold: number;
};

export async function getProductForEditor(id: string): Promise<ProductEditorData | null> {
  const p = await db.product.findUnique({
    where: { id },
    include: {
      options: {
        orderBy: { position: "asc" },
        include: { values: { orderBy: { position: "asc" } } },
      },
      variants: {
        orderBy: { position: "asc" },
        include: {
          optionValues: {
            include: { optionValue: { include: { option: { select: { name: true } } } } },
          },
          image: { select: { mediaId: true } },
        },
      },
      images: { orderBy: { position: "asc" }, include: { media: true } },
      collections: { where: { collection: { type: "MANUAL" } }, select: { collectionId: true } },
    },
  });
  if (!p) return null;
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    descriptionHtml: p.descriptionHtml ?? "",
    status: p.status,
    publishAt: p.publishAt?.toISOString() ?? null,
    categoryId: p.categoryId,
    collectionIds: p.collections.map((c) => c.collectionId),
    tags: p.tags,
    seoTitle: p.seoTitle ?? "",
    seoDescription: p.seoDescription ?? "",
    lowStockThreshold: p.lowStockThreshold,
    allowBackorder: p.allowBackorder,
    options: p.options.map((o) => ({ name: o.name, values: o.values.map((v) => v.value) })),
    variants: p.variants.map((v) => ({
      id: v.id,
      title: v.title,
      optionValues: Object.fromEntries(
        v.optionValues.map((ov) => [ov.optionValue.option.name, ov.optionValue.value]),
      ),
      sku: v.sku ?? "",
      barcode: v.barcode ?? "",
      priceCents: v.priceCents,
      compareAtPriceCents: v.compareAtPriceCents,
      costCents: v.costCents,
      weightGrams: v.weightGrams,
      stock: v.stock,
      imageMediaId: v.image?.mediaId ?? null,
    })),
    images: p.images.map((i) => ({
      mediaId: i.mediaId,
      url: i.media.url,
      alt: i.alt ?? i.media.alt,
      width: i.media.width,
      height: i.media.height,
    })),
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    unitsSold: p.unitsSold,
  };
}

export async function getProductCounts() {
  const [all, active, draft, archived] = await Promise.all([
    db.product.count(),
    db.product.count({ where: { status: "ACTIVE" } }),
    db.product.count({ where: { status: "DRAFT" } }),
    db.product.count({ where: { status: "ARCHIVED" } }),
  ]);
  return { all, active, draft, archived };
}

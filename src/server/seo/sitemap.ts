import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { flattenTree } from "@/lib/catalog/categories";
import { CATALOG_TAG, CONTENT_TAG, getCategoryTree } from "@/server/catalog/queries";
import { visibleProductWhere } from "@/server/catalog/where";
import { db } from "@/server/db";

/** Products per sitemap file (Google allows 50,000 URLs; smaller files are friendlier). */
export const PRODUCTS_PER_SITEMAP = 10_000;

/** Sitemap ids: "pages" (home, categories, collections, content) and "products-N". */
export async function sitemapIds(): Promise<string[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const products = await db.product.count({ where: visibleProductWhere(new Date()) });
  const files = Math.max(1, Math.ceil(products / PRODUCTS_PER_SITEMAP));
  return ["pages", ...Array.from({ length: files }, (_, i) => `products-${i}`)];
}

export async function sitemapPages() {
  "use cache";
  cacheTag(CATALOG_TAG, CONTENT_TAG);
  cacheLife("hours");
  const [tree, collections, pages] = await Promise.all([
    getCategoryTree(),
    db.collection.findMany({
      where: { isPublished: true },
      orderBy: { slug: "asc" },
      select: { slug: true },
    }),
    db.page.findMany({
      where: { isPublished: true },
      orderBy: { slug: "asc" },
      select: { slug: true, updatedAt: true },
    }),
  ]);
  return {
    categories: flattenTree(tree).map((c) => `/categories/${c.path.join("/")}`),
    collections: ["all", ...collections.map((c) => c.slug).filter((s) => s !== "all")].map(
      (slug) => `/collections/${slug}`,
    ),
    pages: pages.map((p) => ({ path: `/pages/${p.slug}`, updatedAt: p.updatedAt })),
  };
}

export async function sitemapProducts(chunk: number) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const rows = await db.product.findMany({
    where: visibleProductWhere(new Date()),
    // Stable order, so a product stays in the same file between requests.
    orderBy: { id: "asc" },
    skip: chunk * PRODUCTS_PER_SITEMAP,
    take: PRODUCTS_PER_SITEMAP,
    select: {
      slug: true,
      updatedAt: true,
      images: {
        orderBy: { position: "asc" },
        take: 1,
        select: { media: { select: { url: true } } },
      },
    },
  });
  return rows.map((r) => ({
    path: `/products/${r.slug}`,
    updatedAt: r.updatedAt,
    image: r.images[0]?.media.url ?? null,
  }));
}

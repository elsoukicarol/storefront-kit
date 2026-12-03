import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/seo/json-ld";
import { env } from "@/server/env";
import { sitemapIds, sitemapPages, sitemapProducts } from "@/server/seo/sitemap";

/**
 * Sitemaps at /sitemap/pages.xml and /sitemap/products-N.xml, all listed in
 * robots.txt. Only what shoppers can see: published collections and pages,
 * products that are active and past their publish date.
 */
export async function generateSitemaps() {
  return (await sitemapIds()).map((id) => ({ id }));
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = await props.id;
  const site = env().NEXT_PUBLIC_SITE_URL;
  const url = (path: string) => absoluteUrl(path, site);

  if (id === "pages") {
    const { categories, collections, pages } = await sitemapPages();
    return [
      { url: url("/"), changeFrequency: "daily", priority: 1 },
      ...collections.map((path) => ({ url: url(path), changeFrequency: "daily" as const })),
      ...categories.map((path) => ({ url: url(path), changeFrequency: "daily" as const })),
      ...pages.map((p) => ({ url: url(p.path), lastModified: p.updatedAt })),
    ];
  }

  const chunk = /^products-(\d+)$/.exec(id);
  if (!chunk) return [];
  const products = await sitemapProducts(Number(chunk[1]));
  return products.map((p) => ({
    url: url(p.path),
    lastModified: p.updatedAt,
    ...(p.image ? { images: [url(p.image)] } : {}),
  }));
}

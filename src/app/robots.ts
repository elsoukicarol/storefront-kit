import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/seo/json-ld";
import { env } from "@/server/env";
import { sitemapIds } from "@/server/seo/sitemap";

/**
 * Crawlers may index the storefront but not the admin, API, account,
 * cart or checkout. Preview deployments (VERCEL_ENV=preview) and stores with
 * ALLOW_INDEXING=false ask crawlers to stay out entirely.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const site = env().NEXT_PUBLIC_SITE_URL;
  const blocked =
    process.env.ALLOW_INDEXING === "false" ||
    (process.env.VERCEL_ENV !== undefined && process.env.VERCEL_ENV !== "production");
  if (blocked) return { rules: { userAgent: "*", disallow: "/" } };

  const ids = await sitemapIds();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/account", "/cart", "/checkout", "/order/"],
    },
    sitemap: ids.map((id) => absoluteUrl(`/sitemap/${id}.xml`, site)),
    host: site,
  };
}

import "server-only";

import type { Metadata } from "next";

import { getBrand } from "@/server/settings/brand";

type OpenGraph = NonNullable<Metadata["openGraph"]>;
type OgImage = { url: string; alt?: string; width?: number; height?: number };

/** The owner's sharing image, or the one generated from the brand (src/app/og/route.tsx). */
export function defaultOgImage(brand: Awaited<ReturnType<typeof getBrand>>): OgImage | string {
  return brand.seo.ogImage ?? { url: "/og", width: 1200, height: 630, alt: brand.name };
}

/**
 * A page's complete `openGraph`. Next replaces `openGraph` as a whole when a
 * page sets it, so each page must repeat the site name and fallback image.
 * SVGs are skipped: social networks don't render them.
 */
export async function openGraphFor(page: {
  title: string;
  description?: string | null;
  url: string;
  type?: "website" | "article";
  images?: (OgImage | string | null | undefined)[];
}): Promise<OpenGraph> {
  const brand = await getBrand();
  const images = (page.images ?? []).filter(
    (i): i is OgImage | string => !!i && !(typeof i === "string" ? i : i.url).endsWith(".svg"),
  );
  return {
    type: page.type ?? "website",
    siteName: brand.name,
    locale: brand.currency.locale.replace("-", "_"),
    title: page.title,
    ...(page.description ? { description: page.description } : {}),
    url: page.url,
    images: images.length ? images : [defaultOgImage(brand)],
  };
}

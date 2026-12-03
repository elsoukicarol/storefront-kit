import { toMajorUnits, minorUnits, type CurrencyCode } from "@/lib/money/money";

/**
 * schema.org structured data (JSON-LD) for search engines. Pure builders, so
 * they're testable without Next.js; `<JsonLd>` renders them.
 */

export type JsonLdObject = { "@context"?: "https://schema.org"; "@type": string } & Record<
  string,
  unknown
>;

/** Absolute URL for a site path; absolute URLs pass through. */
export function absoluteUrl(pathOrUrl: string, siteUrl: string): string {
  return new URL(pathOrUrl, siteUrl).toString();
}

/** Visible text of sanitized HTML, whitespace collapsed, cut at a word near `max`. */
export function plainText(html: string, max = 5000): string {
  const text = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * JSON for a `<script type="application/ld+json">`. Escapes characters that
 * could end the script element or break it as JavaScript, so text from
 * products or reviews can't inject markup.
 */
export function serializeJsonLd(data: JsonLdObject | JsonLdObject[]): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function price(cents: number, currency: CurrencyCode): string {
  return toMajorUnits(cents, currency).toFixed(minorUnits(currency));
}

export type ProductLdInput = {
  slug: string;
  title: string;
  descriptionHtml: string | null;
  seoDescription: string | null;
  allowBackorder: boolean;
  ratingAvg: number | null;
  ratingCount: number;
  images: { url: string }[];
  variants: {
    id: string;
    title: string;
    sku: string | null;
    priceCents: number;
    stock: number;
  }[];
};

/**
 * Product with one Offer per variant, in the base currency. Ratings are
 * included only when reviews are switched on and there are some.
 */
export function productJsonLd(
  product: ProductLdInput,
  opts: { siteUrl: string; currency: CurrencyCode; brandName: string; reviews: boolean },
): JsonLdObject {
  const url = absoluteUrl(`/products/${product.slug}`, opts.siteUrl);
  const description =
    product.seoDescription ?? (product.descriptionHtml ? plainText(product.descriptionHtml) : "");
  const single = product.variants.length === 1;
  const offers = product.variants.map((v) => ({
    "@type": "Offer",
    url: single ? url : `${url}?variant=${encodeURIComponent(v.id)}`,
    ...(v.sku ? { sku: v.sku } : {}),
    ...(single ? {} : { name: v.title }),
    price: price(v.priceCents, opts.currency),
    priceCurrency: opts.currency,
    availability:
      v.stock > 0
        ? "https://schema.org/InStock"
        : product.allowBackorder
          ? "https://schema.org/BackOrder"
          : "https://schema.org/OutOfStock",
    itemCondition: "https://schema.org/NewCondition",
  }));
  const skus = product.variants.map((v) => v.sku).filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    url,
    ...(description ? { description } : {}),
    ...(product.images.length
      ? { image: product.images.map((i) => absoluteUrl(i.url, opts.siteUrl)) }
      : {}),
    ...(single && skus[0] ? { sku: skus[0] } : {}),
    brand: { "@type": "Brand", name: opts.brandName },
    ...(offers.length ? { offers: single ? offers[0] : offers } : {}),
    ...(opts.reviews && product.ratingAvg !== null && product.ratingCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Math.round(product.ratingAvg * 10) / 10,
            reviewCount: product.ratingCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

/** Breadcrumb trail; the last item is the current page. */
export function breadcrumbJsonLd(
  items: { name: string; path: string }[],
  siteUrl: string,
): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path, siteUrl),
    })),
  };
}

export type StoreLdInput = {
  name: string;
  description: string;
  logo: string;
  contact: { email: string; phone?: string };
  social: Record<string, string | undefined>;
};

/** The store as an Organization (logo, contact, social profiles) and a WebSite with search. */
export function storeJsonLd(store: StoreLdInput, siteUrl: string): JsonLdObject[] {
  const url = absoluteUrl("/", siteUrl);
  const sameAs = Object.values(store.social).filter((v): v is string => !!v);
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": `${url}#organization`,
      name: store.name,
      url,
      logo: absoluteUrl(store.logo, siteUrl),
      ...(sameAs.length ? { sameAs } : {}),
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer service",
        email: store.contact.email,
        ...(store.contact.phone ? { telephone: store.contact.phone } : {}),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": `${url}#website`,
      name: store.name,
      url,
      ...(store.description ? { description: store.description } : {}),
      publisher: { "@id": `${url}#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${absoluteUrl("/search", siteUrl)}?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
  ];
}

/** A collection or category page listing products. */
export function collectionPageJsonLd(
  page: { name: string; path: string; description: string | null },
  siteUrl: string,
): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: page.name,
    url: absoluteUrl(page.path, siteUrl),
    ...(page.description ? { description: page.description } : {}),
  };
}

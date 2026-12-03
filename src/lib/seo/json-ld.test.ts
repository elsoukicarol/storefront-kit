import { describe, expect, it } from "vitest";

import {
  absoluteUrl,
  breadcrumbJsonLd,
  plainText,
  productJsonLd,
  serializeJsonLd,
  storeJsonLd,
  type ProductLdInput,
} from "./json-ld";

const SITE = "https://shop.example";

const product: ProductLdInput = {
  slug: "linen-shirt",
  title: "Linen Shirt",
  descriptionHtml: "<p>Soft &amp; breathable.</p><ul><li>100% linen</li></ul>",
  seoDescription: null,
  allowBackorder: false,
  ratingAvg: 4.26,
  ratingCount: 12,
  images: [{ url: "/media/shirt.jpg" }, { url: "https://cdn.example/b.jpg" }],
  variants: [
    { id: "v1", title: "S", sku: "LS-S", priceCents: 4500, stock: 3 },
    { id: "v2", title: "M", sku: "LS-M", priceCents: 4500, stock: 0 },
  ],
};
const opts = { siteUrl: SITE, currency: "USD", brandName: "Acme", reviews: true };

describe("absoluteUrl", () => {
  it("resolves paths and keeps absolute URLs", () => {
    expect(absoluteUrl("/products/a", SITE)).toBe("https://shop.example/products/a");
    expect(absoluteUrl("https://cdn.example/x.jpg", SITE)).toBe("https://cdn.example/x.jpg");
  });
});

describe("plainText", () => {
  it("strips tags and decodes entities", () => {
    expect(plainText(product.descriptionHtml!)).toBe("Soft & breathable. 100% linen");
  });
  it("cuts at a word boundary", () => {
    expect(plainText("<p>one two three four five</p>", 12)).toBe("one two…");
  });
});

describe("productJsonLd", () => {
  it("has one offer per variant with price, currency and stock", () => {
    const ld = productJsonLd(product, opts);
    expect(ld).toMatchObject({
      "@type": "Product",
      name: "Linen Shirt",
      url: "https://shop.example/products/linen-shirt",
      description: "Soft & breathable. 100% linen",
      image: ["https://shop.example/media/shirt.jpg", "https://cdn.example/b.jpg"],
      brand: { "@type": "Brand", name: "Acme" },
      aggregateRating: { ratingValue: 4.3, reviewCount: 12 },
    });
    expect(ld.offers).toEqual([
      expect.objectContaining({
        sku: "LS-S",
        price: "45.00",
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
        url: "https://shop.example/products/linen-shirt?variant=v1",
      }),
      expect.objectContaining({ sku: "LS-M", availability: "https://schema.org/OutOfStock" }),
    ]);
  });

  it("uses a single offer and SKU for a one-variant product", () => {
    const ld = productJsonLd({ ...product, variants: [product.variants[0]!] }, opts);
    expect(ld.sku).toBe("LS-S");
    expect(ld.offers).toMatchObject({
      "@type": "Offer",
      url: "https://shop.example/products/linen-shirt",
    });
  });

  it("marks backorders and leaves out ratings when reviews are off", () => {
    const ld = productJsonLd({ ...product, allowBackorder: true }, { ...opts, reviews: false });
    expect((ld.offers as { availability: string }[])[1]!.availability).toBe(
      "https://schema.org/BackOrder",
    );
    expect(ld.aggregateRating).toBeUndefined();
  });

  it("prices zero-decimal currencies without decimals", () => {
    const ld = productJsonLd(
      { ...product, variants: [{ ...product.variants[0]!, priceCents: 4500 }] },
      { ...opts, currency: "JPY" },
    );
    expect((ld.offers as { price: string }).price).toBe("4500");
  });
});

describe("breadcrumbJsonLd and storeJsonLd", () => {
  it("numbers breadcrumbs from 1 with absolute URLs", () => {
    const ld = breadcrumbJsonLd(
      [
        { name: "Home", path: "/" },
        { name: "Shirts", path: "/categories/shirts" },
      ],
      SITE,
    );
    expect(ld.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: "https://shop.example/" },
      {
        "@type": "ListItem",
        position: 2,
        name: "Shirts",
        item: "https://shop.example/categories/shirts",
      },
    ]);
  });

  it("lists only the social profiles that are set", () => {
    const [org, site] = storeJsonLd(
      {
        name: "Acme",
        description: "Good things",
        logo: "/brand/mark.svg",
        contact: { email: "hi@acme.test" },
        social: { instagram: "https://instagram.com/acme", x: undefined },
      },
      SITE,
    );
    expect(org).toMatchObject({
      logo: "https://shop.example/brand/mark.svg",
      sameAs: ["https://instagram.com/acme"],
    });
    expect(site).toMatchObject({
      potentialAction: {
        target: { urlTemplate: "https://shop.example/search?q={search_term_string}" },
      },
    });
  });
});

describe("serializeJsonLd", () => {
  it("can't close the script element", () => {
    const out = serializeJsonLd({ "@type": "Thing", name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("</script>");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>");
  });
});

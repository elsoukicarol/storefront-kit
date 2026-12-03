import { expect, test, type Page } from "@playwright/test";

/** Phase 6: robots.txt, sitemaps, structured data and sharing metadata. */

type Ld = { "@type": string } & Record<string, unknown>;

async function readJsonLd(page: Page): Promise<Ld[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.flatMap((b) => JSON.parse(b) as Ld | Ld[]);
}

/** Structured data on the page, once a block of `type` has streamed in. */
async function jsonLd(page: Page, type: string): Promise<Ld[]> {
  await expect.poll(async () => (await readJsonLd(page)).map((d) => d["@type"])).toContain(type);
  return readJsonLd(page);
}

const meta = (page: Page, selector: string) =>
  page.locator(selector).first().getAttribute("content");

test("robots.txt keeps private areas out and lists every sitemap", async ({ request }) => {
  const body = await (await request.get("/robots.txt")).text();
  for (const path of ["/admin", "/api/", "/account", "/cart", "/checkout"]) {
    expect(body).toContain(`Disallow: ${path}`);
  }
  const sitemaps = [...body.matchAll(/^Sitemap: (.+)$/gm)].map((m) => new URL(m[1]!).pathname);
  expect(sitemaps).toContain("/sitemap/pages.xml");
  expect(sitemaps).toContain("/sitemap/products-0.xml");

  const pages = await (await request.get("/sitemap/pages.xml")).text();
  expect(pages).toContain("/collections/all</loc>");
  expect(pages).toMatch(/\/categories\/[a-z0-9-]+<\/loc>/);
  expect(pages).toMatch(/\/pages\/[a-z0-9-]+<\/loc>/);

  const products = await (await request.get("/sitemap/products-0.xml")).text();
  expect(products).toContain("/products/stoneware-mug</loc>");
  expect(products).toContain("<image:loc>");
});

test("product pages describe the product for search and sharing", async ({ page }) => {
  await page.goto("/products/stoneware-mug");
  const ld = await jsonLd(page, "Product");
  const product = ld.find((d) => d["@type"] === "Product")!;
  expect(product).toMatchObject({ name: expect.any(String), brand: { "@type": "Brand" } });
  const offers = [product.offers].flat() as Record<string, string>[];
  expect(offers.length).toBeGreaterThan(0);
  expect(offers[0]).toMatchObject({
    "@type": "Offer",
    priceCurrency: "USD",
    price: expect.stringMatching(/^\d+\.\d{2}$/),
    availability: expect.stringMatching(/^https:\/\/schema.org\/(InStock|OutOfStock|BackOrder)$/),
  });
  const crumbs = ld.find((d) => d["@type"] === "BreadcrumbList")!;
  const items = crumbs.itemListElement as { name: string; item: string }[];
  expect(items[0]!.name).toBe("Home");
  expect(new URL(items.at(-1)!.item).pathname).toBe("/products/stoneware-mug");

  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/products\/stoneware-mug$/,
  );
  await expect(page.locator('meta[property="og:title"]').first()).toHaveAttribute("content", /.+/);
  await expect(page.locator('meta[property="og:site_name"]').first()).toHaveAttribute(
    "content",
    /.+/,
  );
  await expect(page.locator('meta[property="og:description"]').first()).toHaveAttribute(
    "content",
    /.+/,
  );
  // The demo images are SVG, which social networks can't show: the brand card is used.
  await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute(
    "content",
    /\/og(\?|$)/,
  );
});

test("the home page describes the store", async ({ page, request }) => {
  await page.goto("/");
  const ld = await jsonLd(page, "WebSite");
  expect(ld.map((d) => d["@type"])).toEqual(expect.arrayContaining(["Organization", "WebSite"]));
  const site = ld.find((d) => d["@type"] === "WebSite")!;
  expect(JSON.stringify(site.potentialAction)).toContain("/search?q={search_term_string}");

  await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute(
    "content",
    /\/og/,
  );
  const image = await request.get(
    new URL((await meta(page, 'meta[property="og:image"]'))!).pathname,
  );
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
});

test("filtered listings stay out of the index; pages keep their own URL", async ({ page }) => {
  await page.goto("/collections/all?page=2");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/collections\/all\?page=2$/,
  );
  expect(await page.locator('meta[name="robots"]').count()).toBe(0);
  await jsonLd(page, "CollectionPage");

  await page.goto("/collections/all?sort=price-asc");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/collections\/all$/,
  );
});

test("text from the store can't break out of structured data", async ({ page }) => {
  await page.goto("/products/stoneware-mug");
  await jsonLd(page, "Product");
  for (const block of await page.locator('script[type="application/ld+json"]').allInnerTexts()) {
    expect(block).not.toMatch(/<\/script/i);
  }
});

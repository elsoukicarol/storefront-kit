import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";

import { JsonLd } from "@/components/seo/json-ld";
import { storeJsonLd } from "@/lib/seo/json-ld";
import { env } from "@/server/env";
import { openGraphFor } from "@/server/seo/metadata";

import { Hero } from "@/components/storefront/home/hero";
import { PromoBanner } from "@/components/storefront/home/promo-banner";
import { NewsletterForm } from "@/components/storefront/newsletter-form";
import { ProductGrid, ProductGridSkeleton } from "@/components/storefront/product-card";
import { SectionHeading } from "@/components/storefront/section-heading";
import {
  getActiveBanners,
  getBestSellers,
  getCategoryTree,
  getHomeCollections,
} from "@/server/catalog/queries";
import type { ProductCardData } from "@/server/catalog/types";
import { getRequestCurrency } from "@/server/currency";
import { getBrand } from "@/server/settings/brand";

/** Prices depend on the shopper's currency (a cookie), so grids stream in. */
async function PricedGrid({
  products,
  showRating,
}: {
  products: ProductCardData[];
  showRating: boolean;
}) {
  const ctx = await getRequestCurrency();
  return <ProductGrid products={products} ctx={ctx} showRating={showRating} />;
}

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return {
    alternates: { canonical: "/" },
    openGraph: await openGraphFor({
      title: brand.seo.defaultTitle,
      description: brand.seo.description,
      url: "/",
    }),
  };
}

export default async function HomePage() {
  const [brand, banners, [promo], collections, bestSellers, categories] = await Promise.all([
    getBrand(),
    getActiveBanners("hero"),
    getActiveBanners("promo"),
    getHomeCollections(4),
    getBestSellers(8),
    getCategoryTree(),
  ]);
  const showRating = brand.features.reviews;

  return (
    <>
      <JsonLd
        data={storeJsonLd(
          {
            name: brand.name,
            description: brand.seo.description,
            logo: brand.logo.mark ?? brand.logo.default,
            contact: brand.contact,
            social: brand.social,
          },
          env().NEXT_PUBLIC_SITE_URL,
        )}
      />
      {banners.length > 0 ? (
        <Hero banners={banners} />
      ) : (
        <h1 className="mx-auto max-w-7xl px-4 pt-12 text-4xl font-semibold sm:px-6">
          {brand.name}
        </h1>
      )}

      {collections
        .filter((c) => c.products.length > 0)
        .map((collection) => (
          <section
            key={collection.id}
            aria-labelledby={`c-${collection.slug}`}
            className="mx-auto max-w-7xl px-4 pt-20 sm:px-6"
          >
            <SectionHeading
              id={`c-${collection.slug}`}
              title={collection.title}
              description={collection.description}
              href={`/collections/${collection.slug}`}
            />
            <Suspense fallback={<ProductGridSkeleton count={4} />}>
              <PricedGrid products={collection.products} showRating={showRating} />
            </Suspense>
          </section>
        ))}

      {promo && <PromoBanner banner={promo} />}

      {categories.length > 0 && (
        <section
          aria-labelledby="shop-by-category"
          className="mx-auto max-w-7xl px-4 pt-20 sm:px-6"
        >
          <SectionHeading id="shop-by-category" title="Shop by category" />
          <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  href={`/categories/${category.path.join("/")}`}
                  className="relative flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-xl bg-muted p-5 transition-colors hover:bg-secondary"
                >
                  {category.imageUrl && (
                    <Image
                      src={category.imageUrl}
                      alt=""
                      fill
                      sizes="(min-width: 1280px) 300px, (min-width: 1024px) 25vw, 50vw"
                      className="object-cover opacity-70"
                    />
                  )}
                  <span className="relative font-heading text-xl font-semibold">
                    {category.name}
                  </span>
                  {category.description && (
                    <span className="relative mt-1 line-clamp-2 text-sm text-muted-foreground">
                      {category.description}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {bestSellers.length > 0 && (
        <section aria-labelledby="best-sellers" className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
          <SectionHeading
            id="best-sellers"
            title="Best sellers"
            href="/collections/all?sort=best-selling"
          />
          <Suspense fallback={<ProductGridSkeleton />}>
            <PricedGrid products={bestSellers} showRating={showRating} />
          </Suspense>
        </section>
      )}

      <section
        aria-labelledby="newsletter-heading"
        className="mx-auto max-w-7xl px-4 pt-20 sm:px-6"
      >
        <div className="flex flex-col items-start gap-6 rounded-2xl bg-primary p-8 text-primary-foreground sm:p-12 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-lg">
            <h2 id="newsletter-heading" className="text-2xl font-semibold sm:text-3xl">
              Stay in the loop
            </h2>
            <p className="mt-2 opacity-90">
              New arrivals, restocks and subscriber-only offers, straight to your inbox.
            </p>
          </div>
          <NewsletterForm id="home-newsletter" />
        </div>
      </section>
    </>
  );
}

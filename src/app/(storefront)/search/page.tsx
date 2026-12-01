import type { Metadata } from "next";
import { Suspense } from "react";

import { ProductListing } from "@/components/storefront/catalog/product-listing";
import { PageHeader } from "@/components/storefront/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseListingParams } from "@/lib/catalog/listing-params";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = {
  title: "Search",
  // Result pages are thin, duplicate content: keep them out of search engines.
  robots: { index: false, follow: true },
};

async function SearchContent({ searchParams }: PageProps<"/search">) {
  const [raw, brand] = await Promise.all([searchParams, getBrand()]);
  const { q } = parseListingParams(raw);
  return (
    <>
      <PageHeader title={q ? `Results for “${q}”` : "Search"} crumbs={[{ label: "Search" }]} />
      <form action="/search" role="search" className="mb-10 flex max-w-xl gap-2">
        <label htmlFor="search-q" className="sr-only">
          Search products
        </label>
        <Input
          id="search-q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search products"
          autoFocus={!q}
        />
        <Button type="submit">Search</Button>
      </form>
      {q && (
        <ProductListing
          scope={{ type: "search", q }}
          basePath="/search"
          searchParams={searchParams as Promise<Record<string, string | string[] | undefined>>}
          showRating={brand.features.reviews}
        />
      )}
    </>
  );
}

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Suspense fallback={<div className="mb-10 h-24 animate-pulse rounded-xl bg-muted" />}>
        <SearchContent {...props} />
      </Suspense>
    </div>
  );
}

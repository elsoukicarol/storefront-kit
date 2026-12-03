import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ProductListing } from "@/components/storefront/catalog/product-listing";
import { JsonLd } from "@/components/seo/json-ld";
import { PageHeader } from "@/components/storefront/page-header";
import { listingSeo } from "@/lib/catalog/listing-params";
import { breadcrumbJsonLd, collectionPageJsonLd } from "@/lib/seo/json-ld";
import { getCollectionBySlug } from "@/server/catalog/queries";
import { env } from "@/server/env";
import { openGraphFor } from "@/server/seo/metadata";
import { getBrand } from "@/server/settings/brand";

/** "all" is a virtual collection containing every visible product. */
const ALL = { title: "All products", description: null, seoTitle: null, seoDescription: null };

async function loadCollection(slug: string) {
  if (slug === "all") return { ...ALL, id: null };
  return getCollectionBySlug(slug);
}

export async function generateMetadata({
  params,
  searchParams,
}: PageProps<"/collections/[slug]">): Promise<Metadata> {
  const [{ slug }, raw] = await Promise.all([params, searchParams]);
  const collection = await loadCollection(slug);
  if (!collection) return {};
  const path = `/collections/${slug}`;
  const seo = listingSeo(path, raw);
  const description = collection.seoDescription ?? collection.description ?? undefined;
  const image = "imageUrl" in collection ? collection.imageUrl : null;
  return {
    title: collection.seoTitle ?? collection.title,
    description,
    alternates: { canonical: seo.canonical },
    robots: seo.index ? undefined : { index: false, follow: true },
    openGraph: await openGraphFor({
      title: collection.seoTitle ?? collection.title,
      description,
      url: path,
      images: [image],
    }),
  };
}

async function CollectionContent({ params, searchParams }: PageProps<"/collections/[slug]">) {
  const [{ slug }, brand] = await Promise.all([params, getBrand()]);
  const collection = await loadCollection(slug);
  if (!collection) notFound();
  const path = `/collections/${slug}`;
  const siteUrl = env().NEXT_PUBLIC_SITE_URL;
  return (
    <>
      <JsonLd
        data={[
          collectionPageJsonLd(
            { name: collection.title, path, description: collection.description },
            siteUrl,
          ),
          breadcrumbJsonLd(
            [
              { name: "Home", path: "/" },
              { name: collection.title, path },
            ],
            siteUrl,
          ),
        ]}
      />
      <PageHeader
        title={collection.title}
        description={collection.description}
        crumbs={[{ label: collection.title }]}
      />
      <ProductListing
        scope={
          collection.id ? { type: "collection", collectionId: collection.id } : { type: "all" }
        }
        basePath={`/collections/${slug}`}
        searchParams={searchParams as Promise<Record<string, string | string[] | undefined>>}
        showRating={brand.features.reviews}
      />
    </>
  );
}

export default function CollectionPage(props: PageProps<"/collections/[slug]">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Suspense fallback={<div className="mb-10 h-24 animate-pulse rounded-xl bg-muted" />}>
        <CollectionContent {...props} />
      </Suspense>
    </div>
  );
}

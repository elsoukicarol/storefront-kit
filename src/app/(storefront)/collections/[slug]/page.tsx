import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ProductListing } from "@/components/storefront/catalog/product-listing";
import { PageHeader } from "@/components/storefront/page-header";
import { getCollectionBySlug } from "@/server/catalog/queries";
import { getBrand } from "@/server/settings/brand";

/** "all" is a virtual collection containing every visible product. */
const ALL = { title: "All products", description: null, seoTitle: null, seoDescription: null };

async function loadCollection(slug: string) {
  if (slug === "all") return { ...ALL, id: null };
  return getCollectionBySlug(slug);
}

export async function generateMetadata({
  params,
}: PageProps<"/collections/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const collection = await loadCollection(slug);
  if (!collection) return {};
  return {
    title: collection.seoTitle ?? collection.title,
    description: collection.seoDescription ?? collection.description ?? undefined,
    alternates: { canonical: `/collections/${slug}` },
  };
}

async function CollectionContent({ params, searchParams }: PageProps<"/collections/[slug]">) {
  const [{ slug }, brand] = await Promise.all([params, getBrand()]);
  const collection = await loadCollection(slug);
  if (!collection) notFound();
  return (
    <>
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

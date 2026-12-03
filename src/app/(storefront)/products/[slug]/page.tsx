import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Breadcrumbs } from "@/components/storefront/page-header";
import { ProductGrid, ProductGridSkeleton } from "@/components/storefront/product-card";
import { ProductView } from "@/components/storefront/product/product-view";
import { ProductReviews } from "@/components/storefront/product/reviews";
import { ReviewSlot } from "@/components/storefront/product/review-slot";
import { RatingStars } from "@/components/storefront/rating-stars";
import { WishlistButton } from "@/components/storefront/wishlist-button";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbJsonLd, plainText, productJsonLd } from "@/lib/seo/json-ld";
import { getWishlistProductIds } from "@/server/account/queries";
import { getCurrentUser } from "@/server/auth/session";
import { ancestorsOf } from "@/lib/catalog/categories";
import { getCategoryTree, getProductBySlug, getRelatedProducts } from "@/server/catalog/queries";
import { getRequestCurrency } from "@/server/currency";
import { env } from "@/server/env";
import { openGraphFor } from "@/server/seo/metadata";
import { getBrand } from "@/server/settings/brand";

export async function generateMetadata({
  params,
}: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return {};
  const description =
    product.seoDescription ??
    (product.descriptionHtml ? plainText(product.descriptionHtml, 160) : undefined);
  return {
    title: product.seoTitle ?? product.title,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: await openGraphFor({
      title: product.seoTitle ?? product.title,
      description,
      url: `/products/${product.slug}`,
      images: product.images.slice(0, 4).map((img) => ({
        url: img.url,
        alt: img.alt,
        width: img.width ?? undefined,
        height: img.height ?? undefined,
      })),
    }),
  };
}

async function RelatedProducts({
  productId,
  categoryId,
  tags,
  showRating,
}: {
  productId: string;
  categoryId: string | null;
  tags: string[];
  showRating: boolean;
}) {
  const [related, ctx] = await Promise.all([
    getRelatedProducts(productId, categoryId, tags),
    getRequestCurrency(),
  ]);
  if (related.length === 0) return null;
  return (
    <section aria-labelledby="related-heading" className="border-t pt-16">
      <h2 id="related-heading" className="mb-6 text-2xl font-semibold tracking-tight">
        You may also like
      </h2>
      <ProductGrid products={related} ctx={ctx} showRating={showRating} />
    </section>
  );
}

async function ProductWishlist({
  productId,
  productTitle,
  slug,
}: {
  productId: string;
  productTitle: string;
  slug: string;
}) {
  const user = await getCurrentUser();
  const ids = user ? await getWishlistProductIds(user) : [];
  return (
    <WishlistButton
      productId={productId}
      productTitle={productTitle}
      wishlisted={ids.includes(productId)}
      signedIn={!!user}
      returnTo={`/products/${slug}`}
    />
  );
}

async function ProductContent({ params, searchParams }: PageProps<"/products/[slug]">) {
  const [{ slug }, query, brand, ctx, tree] = await Promise.all([
    params,
    searchParams,
    getBrand(),
    getRequestCurrency(),
    getCategoryTree(),
  ]);
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const crumbs = product.categoryId
    ? ancestorsOf(tree, product.categoryId).map((c) => ({
        label: c.name,
        href: `/categories/${c.path.join("/")}`,
      }))
    : [];
  const variantParam = typeof query.variant === "string" ? query.variant : undefined;
  const siteUrl = env().NEXT_PUBLIC_SITE_URL;

  return (
    <div className="space-y-16">
      <JsonLd
        data={[
          productJsonLd(product, {
            siteUrl,
            currency: brand.currency.base,
            brandName: brand.name,
            reviews: brand.features.reviews,
          }),
          breadcrumbJsonLd(
            [
              { name: "Home", path: "/" },
              ...crumbs.map((c) => ({ name: c.label, path: c.href })),
              { name: product.title, path: `/products/${product.slug}` },
            ],
            siteUrl,
          ),
        ]}
      />
      <ProductView
        product={product}
        ctx={ctx}
        initialVariantId={variantParam}
        wishlist={
          brand.features.wishlist && (
            <Suspense fallback={<div className="size-11 shrink-0 rounded-md border" />}>
              <ProductWishlist
                productId={product.id}
                productTitle={product.title}
                slug={product.slug}
              />
            </Suspense>
          )
        }
        header={
          <div className="space-y-3">
            <Breadcrumbs
              items={[{ label: "Home", href: "/" }, ...crumbs, { label: product.title }]}
            />
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{product.title}</h1>
            {brand.features.reviews && product.ratingAvg !== null && product.ratingCount > 0 && (
              <Link href="#reviews-heading" className="inline-block">
                <RatingStars rating={product.ratingAvg} count={product.ratingCount} />
              </Link>
            )}
          </div>
        }
      >
        {product.descriptionHtml && (
          <div
            className="prose prose-sm max-w-none border-t pt-6 prose-brand"
            // Sanitized when saved (src/lib/content/markdown.ts → sanitizeRichText).
            dangerouslySetInnerHTML={{ __html: product.descriptionHtml }}
          />
        )}
      </ProductView>

      {brand.features.reviews && (
        <Suspense fallback={null}>
          <ProductReviews
            productId={product.id}
            locale={brand.currency.locale}
            form={
              <Suspense fallback={null}>
                <ReviewSlot productId={product.id} slug={product.slug} />
              </Suspense>
            }
          />
        </Suspense>
      )}
      <Suspense fallback={<ProductGridSkeleton count={4} />}>
        <RelatedProducts
          productId={product.id}
          categoryId={product.categoryId}
          tags={product.tags}
          showRating={brand.features.reviews}
        />
      </Suspense>
    </div>
  );
}

function ProductSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-2 lg:gap-16" aria-busy="true">
      <div className="aspect-square animate-pulse rounded-xl bg-muted" />
      <div className="space-y-4">
        <div className="h-10 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-6 w-1/4 animate-pulse rounded bg-muted" />
        <div className="h-24 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}

export default function ProductPage(props: PageProps<"/products/[slug]">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Suspense fallback={<ProductSkeleton />}>
        <ProductContent {...props} />
      </Suspense>
    </div>
  );
}

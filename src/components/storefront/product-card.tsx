import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { isAvailable } from "@/lib/catalog/variants";
import { discountPercent, resolvePriceRange, type CurrencyContext } from "@/lib/money/money";
import type { ProductCardData } from "@/server/catalog/types";

import { Price } from "./price";
import { ProductImage } from "./product-image";
import { RatingStars } from "./rating-stars";

type ProductCardProps = {
  product: ProductCardData;
  ctx: CurrencyContext;
  showRating?: boolean;
  priority?: boolean;
};

export function ProductCard({ product, ctx, showRating = true, priority }: ProductCardProps) {
  const range = resolvePriceRange(product.variants, ctx);
  const soldOut = !product.variants.some((v) => isAvailable(v, product.allowBackorder));
  const percentOff = range ? discountPercent(range.min) : null;

  return (
    <article className="group relative flex flex-col gap-3">
      <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
        <ProductImage
          image={product.image}
          sizes="(min-width: 1280px) 300px, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
          priority={priority}
          className="transition duration-500 group-hover:scale-[1.03]"
        />
        {product.hoverImage && (
          <ProductImage
            image={{ ...product.hoverImage, alt: "" }}
            sizes="(min-width: 1280px) 300px, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="opacity-0 transition duration-500 group-hover:opacity-100"
          />
        )}
        <div className="absolute top-2 left-2 flex flex-col items-start gap-1">
          {soldOut && <Badge variant="secondary">Sold out</Badge>}
          {!soldOut && percentOff !== null && percentOff > 0 && (
            <Badge className="bg-destructive text-destructive-foreground">−{percentOff}%</Badge>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="font-sans text-sm leading-snug font-medium">
          <Link
            href={`/products/${product.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {product.title}
          </Link>
        </h3>
        {range && (
          <Price
            price={range.min}
            ctx={ctx}
            from={range.maxCents > range.min.priceCents}
            className="text-sm"
          />
        )}
        {showRating && product.ratingAvg !== null && product.ratingCount > 0 && (
          <RatingStars rating={product.ratingAvg} count={product.ratingCount} />
        )}
      </div>
    </article>
  );
}

export function ProductGrid({
  products,
  ctx,
  showRating,
  priorityCount = 0,
}: {
  products: ProductCardData[];
  ctx: CurrencyContext;
  showRating?: boolean;
  priorityCount?: number;
}) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((product, i) => (
        <li
          key={product.id}
          className="rounded-lg has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring has-[a:focus-visible]:ring-offset-4"
        >
          <ProductCard
            product={product}
            ctx={ctx}
            showRating={showRating}
            priority={i < priorityCount}
          />
        </li>
      ))}
    </ul>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul
      className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4"
      aria-busy="true"
      aria-label="Loading products"
    >
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex flex-col gap-3">
          <div className="aspect-square animate-pulse rounded-lg bg-muted" />
          <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
          <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
        </li>
      ))}
    </ul>
  );
}

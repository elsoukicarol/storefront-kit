import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AccountPageHeader, AccountSkeleton } from "@/components/storefront/account/account-page";
import { ProductGrid } from "@/components/storefront/product-card";
import { Button } from "@/components/ui/button";
import { getWishlistProducts } from "@/server/account/queries";
import { requireUser } from "@/server/auth/session";
import { getProductCardsByIds } from "@/server/catalog/queries";
import { getRequestCurrency } from "@/server/currency";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Wishlist" };

async function Wishlist() {
  const [user, brand, ctx] = await Promise.all([
    requireUser("/account/wishlist"),
    getBrand(),
    getRequestCurrency(),
  ]);
  if (!brand.features.wishlist) notFound();
  const products = await getProductCardsByIds(await getWishlistProducts(user));

  return (
    <>
      <AccountPageHeader
        title="Wishlist"
        description={
          products.length > 0
            ? `${products.length} saved item${products.length === 1 ? "" : "s"}`
            : undefined
        }
      />
      {products.length === 0 ? (
        <div className="rounded-lg border p-8 text-center">
          <p className="mb-4 text-muted-foreground">
            Nothing saved yet. Tap the heart on any product to keep it here.
          </p>
          <Button asChild>
            <Link href="/collections/all">Browse products</Link>
          </Button>
        </div>
      ) : (
        <ProductGrid products={products} ctx={ctx} showRating={brand.features.reviews} />
      )}
    </>
  );
}

export default function WishlistPage() {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <Wishlist />
    </Suspense>
  );
}

import type { Metadata } from "next";

import { CartPageContent } from "@/components/storefront/cart/cart-page";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-3xl font-semibold tracking-tight">Your cart</h1>
      {/* As tall as the loading placeholder, so the footer doesn't jump up when the
          cart turns out to be empty (it's read in the browser after the page loads). */}
      <div className="min-h-60">
        <CartPageContent />
      </div>
    </div>
  );
}

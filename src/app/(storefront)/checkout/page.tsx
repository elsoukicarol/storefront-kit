import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

// Placeholder until Phase 4 (checkout, Stripe, webhooks) replaces this route.
export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="mb-3 text-3xl font-semibold tracking-tight">Checkout</h1>
      <p className="mb-8 text-muted-foreground">
        Checkout isn&apos;t available yet. Your cart is saved, so nothing is lost.
      </p>
      <Button asChild variant="outline">
        <Link href="/cart">Back to cart</Link>
      </Button>
    </div>
  );
}

"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money/money";

import { CartLineItem } from "./cart-line-item";
import { useCart } from "./cart-provider";

export function CartPageContent() {
  const { view, loading } = useCart();

  if (loading || !view) {
    return (
      <div className="grid gap-4" aria-busy="true">
        <div className="h-28 animate-pulse rounded-lg bg-muted" />
        <div className="h-28 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (view.lines.length === 0) {
    return (
      <div className="rounded-lg border p-10 text-center">
        <p className="mb-4 text-muted-foreground">Your cart is empty.</p>
        <Button asChild>
          <Link href="/collections/all">Start shopping</Link>
        </Button>
      </div>
    );
  }

  const blocked = view.lines.some((l) => l.issue === "soldOut" || l.issue === "unavailable");
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <section aria-labelledby="cart-items">
        <h2 id="cart-items" className="sr-only">
          Items
        </h2>
        {view.notices.length > 0 && (
          <ul
            className="mb-4 space-y-1 rounded-lg border border-destructive/30 p-4 text-sm"
            role="status"
          >
            {view.notices.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        <ul className="divide-y border-y">
          {view.lines.map((line) => (
            <CartLineItem key={line.variantId} line={line} currency={view.currency} size="lg" />
          ))}
        </ul>
      </section>
      <aside
        aria-labelledby="cart-summary"
        className="h-fit space-y-4 rounded-lg border p-5 lg:sticky lg:top-24"
      >
        <h2 id="cart-summary" className="text-lg font-semibold">
          Order summary
        </h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">
              Subtotal ({view.itemCount} item{view.itemCount === 1 ? "" : "s"})
            </dt>
            <dd className="font-medium tabular-nums">
              {formatMoney(view.subtotalCents, view.currency.code, view.currency.locale)}
            </dd>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <dt>Shipping & tax</dt>
            <dd>At checkout</dd>
          </div>
        </dl>
        {blocked ? (
          <>
            <Button size="lg" className="h-11 w-full" disabled>
              Checkout
            </Button>
            <p className="text-xs text-destructive">Remove unavailable items to continue.</p>
          </>
        ) : (
          <Button asChild size="lg" className="h-11 w-full">
            <Link href="/checkout">Checkout</Link>
          </Button>
        )}
        <p className="text-xs text-muted-foreground">
          Have a discount code? You can add it at checkout.
        </p>
      </aside>
    </div>
  );
}

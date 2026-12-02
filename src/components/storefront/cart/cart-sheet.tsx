"use client";

import { ShoppingBagIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { formatMoney } from "@/lib/money/money";

import { CartLineItem } from "./cart-line-item";
import { useCart } from "./cart-provider";

/** Header cart button plus the slide-over cart. */
export function CartSheet() {
  const { view, isOpen, setOpen } = useCart();
  const count = view?.itemCount ?? 0;
  const close = () => setOpen(false);
  const blocked = view?.lines.some((l) => l.issue === "soldOut" || l.issue === "unavailable");

  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count > 0 ? `Cart, ${count} item${count === 1 ? "" : "s"}` : "Cart"}
          data-testid="cart-button"
        >
          <ShoppingBagIcon />
          {count > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.65rem] leading-none font-semibold text-primary-foreground tabular-nums"
              aria-hidden
              data-testid="cart-count"
            >
              {count > 99 ? "99+" : count}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>Your cart</SheetTitle>
          <SheetDescription>
            {count > 0 ? `${count} item${count === 1 ? "" : "s"}` : "Your cart is empty."}
          </SheetDescription>
        </SheetHeader>

        {view && view.lines.length > 0 ? (
          <>
            <ul className="flex-1 divide-y overflow-y-auto px-4" aria-label="Cart items">
              {view.lines.map((line) => (
                <CartLineItem
                  key={line.variantId}
                  line={line}
                  currency={view.currency}
                  onNavigate={close}
                />
              ))}
            </ul>
            <SheetFooter className="border-t">
              <div className="flex items-baseline justify-between text-base font-semibold">
                <span>Subtotal</span>
                <span className="tabular-nums" data-testid="cart-subtotal">
                  {formatMoney(view.subtotalCents, view.currency.code, view.currency.locale)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Shipping, taxes and discount codes are calculated at checkout.
              </p>
              {blocked && (
                <p className="text-xs text-destructive">
                  Remove unavailable items to continue to checkout.
                </p>
              )}
              {blocked ? (
                <Button size="lg" className="h-11" disabled>
                  Checkout
                </Button>
              ) : (
                <Button asChild size="lg" className="h-11">
                  <Link href="/checkout" onClick={close}>
                    Checkout
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" size="lg" className="h-11">
                <Link href="/cart" onClick={close}>
                  View cart
                </Link>
              </Button>
            </SheetFooter>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <ShoppingBagIcon className="size-10 text-muted-foreground" aria-hidden />
            <p className="text-muted-foreground">
              {view ? "Nothing here yet." : "Loading your cart…"}
            </p>
            <Button asChild variant="outline" onClick={close}>
              <Link href="/collections/all">Start shopping</Link>
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

"use client";

import { MinusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";

import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money/money";
import type { CartView, CartViewLine } from "@/server/cart/cart";

import { ProductImage } from "../product-image";
import { useCart } from "./cart-provider";

const ISSUE_TEXT = {
  unavailable: "No longer available",
  soldOut: "Sold out",
  reduced: null,
} as const;

export function CartLineItem({
  line,
  currency,
  onNavigate,
  size = "default",
}: {
  line: CartViewLine;
  currency: CartView["currency"];
  onNavigate?: () => void;
  size?: "default" | "lg";
}) {
  const { setQuantity, remove, pending } = useCart();
  const format = (cents: number) => formatMoney(cents, currency.code, currency.locale);
  const blocked = line.issue === "unavailable" || line.issue === "soldOut";
  const href = `/products/${line.slug}?variant=${line.variantId}`;
  const label = line.variantTitle ? `${line.title} (${line.variantTitle})` : line.title;

  return (
    <li className="flex gap-4 py-4" data-testid="cart-line">
      <Link
        href={href}
        onClick={onNavigate}
        className={cn(
          "relative shrink-0 overflow-hidden rounded-md bg-muted",
          size === "lg" ? "size-24 sm:size-28" : "size-20",
          blocked && "opacity-60",
        )}
        tabIndex={-1}
        aria-hidden
      >
        <ProductImage image={line.image ? { ...line.image, alt: "" } : null} sizes="112px" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={href}
              onClick={onNavigate}
              className="line-clamp-2 font-medium hover:underline"
            >
              {line.title}
            </Link>
            {line.variantTitle && (
              <p className="text-sm text-muted-foreground">{line.variantTitle}</p>
            )}
          </div>
          <p className="shrink-0 text-right font-medium tabular-nums">
            {blocked ? "—" : format(line.lineTotalCents)}
          </p>
        </div>
        {line.issue && ISSUE_TEXT[line.issue] && (
          <p className="text-sm font-medium text-destructive">{ISSUE_TEXT[line.issue]}</p>
        )}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          {blocked ? (
            <span />
          ) : (
            <div
              className="flex items-center rounded-md border"
              role="group"
              aria-label={`Quantity for ${label}`}
            >
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Decrease quantity of ${label}`}
                disabled={pending}
                onClick={() => setQuantity(line.variantId, line.quantity - 1)}
              >
                {line.quantity === 1 ? <Trash2Icon /> : <MinusIcon />}
              </Button>
              <span className="min-w-8 text-center text-sm tabular-nums" aria-live="polite">
                <span className="sr-only">Quantity </span>
                {line.quantity}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Increase quantity of ${label}`}
                disabled={pending || line.quantity >= line.maxQuantity}
                onClick={() => setQuantity(line.variantId, line.quantity + 1)}
              >
                <PlusIcon />
              </Button>
            </div>
          )}
          <div className="flex items-center gap-3">
            {!blocked && line.quantity > 1 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {format(line.unitPriceCents)} each
              </span>
            )}
            <Button
              variant="link"
              size="sm"
              className="h-auto px-0 text-muted-foreground"
              disabled={pending}
              onClick={() => remove(line.variantId)}
            >
              Remove<span className="sr-only"> {label}</span>
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}

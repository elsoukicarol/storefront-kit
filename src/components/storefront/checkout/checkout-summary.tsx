"use client";

import { TagIcon, XIcon } from "lucide-react";
import { useId } from "react";

import { cn } from "cn";

import { ProductImage } from "@/components/storefront/product-image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/money/money";
import type { CheckoutQuote } from "@/server/checkout/quote";

export function CheckoutSummary({
  checkout,
  updating,
  codesEnabled,
  codeInput,
  onCodeInput,
  appliedCode,
  codeError,
  onApplyCode,
  onRemoveCode,
}: {
  checkout: CheckoutQuote;
  updating: boolean;
  codesEnabled: boolean;
  codeInput: string;
  onCodeInput: (value: string) => void;
  appliedCode: string | null;
  codeError: string | null;
  onApplyCode: () => void;
  onRemoveCode: () => void;
}) {
  const { cart, quote } = checkout;
  const { code, locale } = cart.currency;
  const money = (cents: number) => formatMoney(cents, code, locale);
  const codeId = useId();
  const codeErrorId = useId();

  const shippingText =
    quote.shipping.status === "needsAddress"
      ? "Enter your address"
      : quote.shipping.status === "unavailable"
        ? "Not available"
        : quote.shippingCents === 0
          ? "Free"
          : money(quote.shippingCents);

  return (
    <section
      aria-labelledby="summary-heading"
      className="h-fit space-y-5 rounded-lg border p-5 lg:sticky lg:top-24"
    >
      <h2 id="summary-heading" className="text-lg font-semibold">
        Order summary
      </h2>

      <ul className="space-y-4">
        {cart.lines.map((line) => (
          <li key={line.variantId} className="flex gap-3" data-testid="checkout-line">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
              <ProductImage image={line.image ? { ...line.image, alt: "" } : null} sizes="64px" />
              <span className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-foreground px-1.5 text-center text-xs text-background tabular-nums">
                <span className="sr-only">Quantity </span>
                {line.quantity}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-medium">{line.title}</p>
              {line.variantTitle && (
                <p className="text-sm text-muted-foreground">{line.variantTitle}</p>
              )}
              {line.issue && line.issue !== "reduced" && (
                <p className="text-sm font-medium text-destructive">
                  {line.issue === "soldOut" ? "Sold out" : "No longer available"}
                </p>
              )}
            </div>
            <p className="text-sm font-medium tabular-nums">{money(line.lineTotalCents)}</p>
          </li>
        ))}
      </ul>

      {codesEnabled && (
        <div className="space-y-2 border-t pt-4">
          {appliedCode ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 font-medium">
                <TagIcon className="size-3.5" aria-hidden />
                {appliedCode}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRemoveCode}
                aria-label={`Remove code ${appliedCode}`}
              >
                <XIcon /> Remove
              </Button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor={codeId}>Discount code</Label>
              <div className="flex gap-2">
                <Input
                  id={codeId}
                  value={codeInput}
                  onChange={(e) => onCodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onApplyCode();
                    }
                  }}
                  autoComplete="off"
                  autoCapitalize="characters"
                  className="h-10"
                  aria-invalid={codeError ? true : undefined}
                  aria-describedby={codeError ? codeErrorId : undefined}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  onClick={onApplyCode}
                  disabled={!codeInput.trim()}
                >
                  Apply
                </Button>
              </div>
            </div>
          )}
          {codeError && (
            <p id={codeErrorId} className="text-sm text-destructive" role="alert">
              {codeError}
            </p>
          )}
        </div>
      )}

      <dl
        className={cn(
          "space-y-2 border-t pt-4 text-sm transition-opacity",
          updating && "opacity-60",
        )}
        aria-busy={updating}
      >
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="tabular-nums">{money(quote.subtotalCents)}</dd>
        </div>
        {quote.discounts
          .filter((d) => d.type !== "FREE_SHIPPING")
          .map((d) => (
            <div key={d.discountId} className="flex justify-between">
              <dt className="text-muted-foreground">{d.code ? `Discount (${d.code})` : d.title}</dt>
              <dd className="tabular-nums">−{money(d.amountCents)}</dd>
            </div>
          ))}
        <div className="flex justify-between">
          <dt className="text-muted-foreground">
            Shipping
            {quote.shipping.status === "ok" ? ` (${quote.shipping.selected.name})` : ""}
          </dt>
          <dd className="tabular-nums">{shippingText}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">
            {quote.pricesIncludeTax ? "Tax (included)" : "Tax"}
            {quote.tax ? ` · ${quote.tax.name}` : ""}
          </dt>
          <dd className="tabular-nums">
            {quote.shipping.status === "needsAddress" ? "—" : money(quote.taxCents)}
          </dd>
        </div>
        <div className="flex justify-between border-t pt-3 text-base font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums" aria-live="polite" data-testid="checkout-total">
            {money(quote.totalCents)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

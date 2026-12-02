import { cn } from "cn";

import { formatMoney, type CurrencyContext, type ResolvedPrice } from "@/lib/money/money";

type PriceProps = {
  price: ResolvedPrice;
  ctx: Pick<CurrencyContext, "code" | "locale">;
  /** Show "From" when variants have different prices. */
  from?: boolean;
  className?: string;
};

/** A price, with the compare-at price struck through when the item is on sale. */
export function Price({ price, ctx, from, className }: PriceProps) {
  const format = (cents: number) => formatMoney(cents, ctx.code, ctx.locale);
  const onSale = price.compareAtPriceCents !== null;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}>
      {onSale && <span className="sr-only">Sale price</span>}
      <span className={cn(onSale && "text-destructive")}>
        {from && "From "}
        <span data-testid="price-amount">{format(price.priceCents)}</span>
      </span>
      {onSale && (
        <>
          <span className="sr-only">Regular price</span>
          <s className="text-[0.9em] text-muted-foreground">{format(price.compareAtPriceCents!)}</s>
        </>
      )}
    </span>
  );
}

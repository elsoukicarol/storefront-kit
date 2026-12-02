import { CheckIcon, XIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  hasActiveFilters,
  serializeListingParams,
  toggleAttribute,
  withParams,
  type ListingParams,
} from "@/lib/catalog/listing-params";
import { convertFromBase, minorUnits, toMajorUnits, type CurrencyContext } from "@/lib/money/money";
import type { Facets } from "@/server/catalog/types";

type FiltersProps = {
  facets: Facets;
  params: ListingParams;
  basePath: string;
  ctx: CurrencyContext;
  idPrefix: string;
};

/**
 * Filters are plain links and a GET form, so they work before JavaScript loads
 * and every filtered view has its own URL. `rel="nofollow"` keeps crawlers out
 * of the filter combinations.
 */
export function Filters({ facets, params, basePath, ctx, idPrefix }: FiltersProps) {
  const href = (next: ListingParams) => `${basePath}${serializeListingParams(next)}`;
  const priceBounds = facets.priceBase
    ? {
        min: Math.floor(
          toMajorUnits(
            convertFromBase(facets.priceBase.min, { ...ctx, rounding: "none" }),
            ctx.code,
          ),
        ),
        max: Math.ceil(
          toMajorUnits(
            convertFromBase(facets.priceBase.max, { ...ctx, rounding: "none" }),
            ctx.code,
          ),
        ),
      }
    : null;
  const step = minorUnits(ctx.code) === 0 ? 1 : 0.01;
  // Keep everything except the price fields when the price form is submitted.
  const kept = new URLSearchParams(
    serializeListingParams(withParams(params, { min: undefined, max: undefined, page: 1 })),
  );

  return (
    <div className="space-y-8">
      {hasActiveFilters(params) && (
        <Link
          href={href(withParams(params, { min: undefined, max: undefined, attributes: {} }))}
          rel="nofollow"
          className="text-sm font-medium underline underline-offset-4"
        >
          Clear all filters
        </Link>
      )}

      {facets.attributes.map((attribute) => (
        <fieldset key={attribute.key}>
          <legend className="mb-3 text-sm font-semibold">{attribute.name}</legend>
          <ul className="space-y-1">
            {attribute.values.map((value) => {
              const checked = params.attributes[attribute.key]?.includes(value.value) ?? false;
              return (
                <li key={value.value}>
                  <Link
                    href={href(toggleAttribute(params, attribute.key, value.value))}
                    rel="nofollow"
                    scroll={false}
                    role="checkbox"
                    aria-checked={checked}
                    className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted"
                  >
                    <span
                      className={cn(
                        "flex size-4 items-center justify-center rounded-sm border border-input",
                        checked && "border-primary bg-primary text-primary-foreground",
                      )}
                      aria-hidden
                    >
                      {checked && <CheckIcon className="size-3" />}
                    </span>
                    <span className="flex-1">{value.label}</span>
                    <span className="text-xs text-muted-foreground">{value.count}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}

      {priceBounds && (
        <form action={basePath} method="get">
          <fieldset>
            <legend className="mb-3 text-sm font-semibold">Price ({ctx.code})</legend>
            {[...kept.entries()].map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <div className="flex items-center gap-2">
              <label htmlFor={`${idPrefix}-min`} className="sr-only">
                Minimum price
              </label>
              <Input
                id={`${idPrefix}-min`}
                name="min"
                type="number"
                inputMode="decimal"
                min={0}
                step={step}
                placeholder={String(priceBounds.min)}
                defaultValue={params.min}
                className="h-9"
              />
              <span aria-hidden>–</span>
              <label htmlFor={`${idPrefix}-max`} className="sr-only">
                Maximum price
              </label>
              <Input
                id={`${idPrefix}-max`}
                name="max"
                type="number"
                inputMode="decimal"
                min={0}
                step={step}
                placeholder={String(priceBounds.max)}
                defaultValue={params.max}
                className="h-9"
              />
            </div>
            <Button type="submit" variant="outline" size="sm" className="mt-3 w-full">
              Apply price
            </Button>
          </fieldset>
        </form>
      )}
    </div>
  );
}

/** Removable chips for the filters currently applied. */
export function ActiveFilters({
  params,
  basePath,
  ctx,
}: {
  params: ListingParams;
  basePath: string;
  ctx: CurrencyContext;
}) {
  const chips: { label: string; href: string }[] = [];
  for (const [name, values] of Object.entries(params.attributes)) {
    for (const value of values) {
      chips.push({
        label: value,
        href: `${basePath}${serializeListingParams(toggleAttribute(params, name, value))}`,
      });
    }
  }
  if (params.min !== undefined || params.max !== undefined) {
    chips.push({
      label: `${params.min ?? 0}–${params.max ?? "∞"} ${ctx.code}`,
      href: `${basePath}${serializeListingParams(withParams(params, { min: undefined, max: undefined }))}`,
    });
  }
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Active filters">
      {chips.map((chip) => (
        <li key={chip.href}>
          <Link
            href={chip.href}
            rel="nofollow"
            scroll={false}
            className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-xs text-secondary-foreground capitalize"
          >
            {chip.label}
            <XIcon className="size-3" aria-hidden />
            <span className="sr-only">(remove filter)</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

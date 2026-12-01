"use client";

import { useMemo, useState } from "react";

import { cn } from "cn";

import {
  findVariant,
  initialSelection,
  isAvailable,
  isValueAvailable,
  selectValue,
  type Selection,
} from "@/lib/catalog/variants";
import { resolvePrice, type CurrencyContext } from "@/lib/money/money";
import type { ProductDetail } from "@/server/catalog/queries";

import { Price } from "../price";
import { ProductImage } from "../product-image";

type ProductViewProps = {
  product: Pick<
    ProductDetail,
    "id" | "title" | "images" | "options" | "variants" | "allowBackorder" | "lowStockThreshold"
  >;
  ctx: CurrencyContext;
  /** Variant id from ?variant= so shared links open the right option. */
  initialVariantId?: string;
  /** Server-rendered extras below the purchase panel (description, rating…). */
  children?: React.ReactNode;
  header: React.ReactNode;
};

function stockMessage(stock: number, allowBackorder: boolean, threshold: number) {
  if (stock <= 0)
    return allowBackorder
      ? { text: "Available on backorder", tone: "muted" }
      : { text: "Sold out", tone: "bad" };
  if (stock <= threshold) return { text: `Only ${stock} left`, tone: "warn" };
  return { text: "In stock", tone: "good" };
}

export function ProductView({
  product,
  ctx,
  initialVariantId,
  header,
  children,
}: ProductViewProps) {
  const startVariant = product.variants.find((v) => v.id === initialVariantId);
  const [selection, setSelection] = useState<Selection>(
    () => startVariant?.options ?? initialSelection(product.variants, product.allowBackorder),
  );
  const variant = findVariant(product.variants, selection) ?? product.variants[0]!;
  const [activeImageId, setActiveImageId] = useState(variant.imageId ?? product.images[0]?.id);
  const activeImage =
    product.images.find((img) => img.id === activeImageId) ?? product.images[0] ?? null;
  const price = useMemo(() => resolvePrice(variant, ctx), [variant, ctx]);
  const stock = stockMessage(variant.stock, product.allowBackorder, product.lowStockThreshold);
  const hasOptions = product.options.length > 0;

  const choose = (name: string, value: string) => {
    const next = selectValue(product.variants, selection, name, value, product.allowBackorder);
    setSelection(next);
    const nextVariant = findVariant(product.variants, next);
    if (nextVariant?.imageId) setActiveImageId(nextVariant.imageId);
    if (nextVariant) {
      // Shareable URL for the selected variant, without a navigation.
      const url = new URL(window.location.href);
      url.searchParams.set("variant", nextVariant.id);
      window.history.replaceState(null, "", url);
    }
  };

  return (
    <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
      {/* Gallery */}
      <div className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <div className="relative aspect-square overflow-hidden rounded-xl bg-muted">
          <ProductImage image={activeImage} sizes="(min-width: 1024px) 50vw, 100vw" priority />
        </div>
        {product.images.length > 1 && (
          <ul className="grid grid-cols-5 gap-3" aria-label="Product images">
            {product.images.map((image, i) => (
              <li key={image.id}>
                <button
                  type="button"
                  onClick={() => setActiveImageId(image.id)}
                  aria-label={`Show image ${i + 1}: ${image.alt}`}
                  aria-pressed={image.id === activeImage?.id}
                  className={cn(
                    "relative block aspect-square w-full overflow-hidden rounded-md bg-muted ring-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    image.id === activeImage?.id
                      ? "ring-2 ring-primary"
                      : "opacity-80 hover:opacity-100",
                  )}
                >
                  <ProductImage image={{ ...image, alt: "" }} sizes="10vw" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Details */}
      <div className="flex flex-col gap-6">
        {header}
        <div aria-live="polite">
          <Price price={price} ctx={ctx} className="text-2xl" />
          {variant.sku && hasOptions && (
            <p className="mt-1 text-xs text-muted-foreground">SKU {variant.sku}</p>
          )}
        </div>

        {product.options.map((option) => (
          <fieldset key={option.name}>
            <legend className="mb-2 text-sm font-medium">
              {option.name}:{" "}
              <span className="font-normal text-muted-foreground">{selection[option.name]}</span>
            </legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={option.name}>
              {option.values.map((value) => {
                const selected = selection[option.name] === value;
                const available = isValueAvailable(
                  product.variants,
                  selection,
                  option.name,
                  value,
                  product.allowBackorder,
                );
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => choose(option.name, value)}
                    className={cn(
                      "min-w-12 rounded-md border border-input px-4 py-2 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "hover:border-foreground",
                      !available && !selected && "text-muted-foreground line-through decoration-1",
                    )}
                  >
                    {value}
                    {!available && <span className="sr-only"> (sold out)</span>}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}

        <p
          className={cn(
            "flex items-center gap-2 text-sm font-medium",
            stock.tone === "bad" && "text-destructive",
            stock.tone === "warn" && "text-accent",
            stock.tone === "muted" && "text-muted-foreground",
          )}
        >
          <span
            className={cn(
              "size-2 rounded-full bg-current",
              stock.tone === "good" && "text-primary",
            )}
            aria-hidden
          />
          {stock.text}
        </p>
        {!isAvailable(variant, product.allowBackorder) && hasOptions && (
          <p className="-mt-4 text-sm text-muted-foreground">
            Try another {product.options.at(-1)?.name.toLowerCase()}.
          </p>
        )}

        {children}
      </div>
    </div>
  );
}

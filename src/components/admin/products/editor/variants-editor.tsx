"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { cn } from "cn";

import { useErrorIds } from "@/components/admin/form-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildVariantGrid,
  cleanOptions,
  combinationCount,
  MAX_OPTIONS,
  MAX_VARIANTS,
  variantTitle,
  type OptionInput,
  type VariantDraft,
} from "@/lib/products/variants";

import type { MediaItem } from "./media-manager";
import { MoneyInput } from "./money-input";

type DraftOption = { name: string; values: string };

const toDraft = (options: OptionInput[]): DraftOption[] =>
  options.map((o) => ({ name: o.name, values: o.values.join(", ") }));
const fromDraft = (draft: DraftOption[]): OptionInput[] =>
  cleanOptions(draft.map((o) => ({ name: o.name, values: o.values.split(",") })));

export function VariantsEditor({
  options,
  variants,
  onChange,
  images,
  currency,
  errors,
  isNew,
}: {
  options: OptionInput[];
  variants: VariantDraft[];
  onChange: (options: OptionInput[], variants: VariantDraft[]) => void;
  images: MediaItem[];
  currency: string;
  errors: Record<string, string>;
  isNew: boolean;
}) {
  const errorId = useErrorIds();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DraftOption[]>(() => toDraft(options));
  const [allPrice, setAllPrice] = useState<number | null>(null);

  const draftOptions = fromDraft(draft);
  const draftCount = combinationCount(draftOptions);
  const preview =
    editing && draftCount <= MAX_VARIANTS
      ? buildVariantGrid(draftOptions, variants, options)
      : variants;
  const removedExisting = variants.some((v) => v.id && !preview.some((n) => n.id === v.id));

  const apply = () => {
    if (draftCount > MAX_VARIANTS) return;
    onChange(draftOptions, buildVariantGrid(draftOptions, variants, options));
    setDraft(toDraft(draftOptions));
    setEditing(false);
  };

  const update = (index: number, patch: Partial<VariantDraft>) =>
    onChange(
      options,
      variants.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    );

  const err = (i: number, field: string) => errors[`variants.${i}.${field}`];
  const rowError = (i: number) => errors[`variants.${i}`];

  return (
    <div className="grid gap-4">
      {/* Options */}
      {editing ? (
        <div className="grid gap-3 rounded-md border bg-muted/30 p-3">
          {draft.map((o, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
              <div className="grid gap-1.5">
                <Label htmlFor={`option-name-${i}`}>Option name</Label>
                <Input
                  id={`option-name-${i}`}
                  value={o.name}
                  placeholder="Size"
                  maxLength={40}
                  onChange={(e) =>
                    setDraft(draft.map((d, j) => (j === i ? { ...d, name: e.target.value } : d)))
                  }
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`option-values-${i}`}>Values, separated by commas</Label>
                <Input
                  id={`option-values-${i}`}
                  value={o.values}
                  placeholder="S, M, L"
                  onChange={(e) =>
                    setDraft(draft.map((d, j) => (j === i ? { ...d, values: e.target.value } : d)))
                  }
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove option ${o.name || i + 1}`}
                onClick={() => setDraft(draft.filter((_, j) => j !== i))}
              >
                <Trash2Icon />
              </Button>
            </div>
          ))}
          {draft.length < MAX_OPTIONS && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() => setDraft([...draft, { name: "", values: "" }])}
            >
              <PlusIcon /> Add option {draft.length === 0 ? "(like size or color)" : ""}
            </Button>
          )}
          <p
            className={cn(
              "text-sm",
              draftCount > MAX_VARIANTS ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {draftCount} variant{draftCount === 1 ? "" : "s"}
            {draftCount > MAX_VARIANTS && ` (the maximum is ${MAX_VARIANTS})`}.
            {removedExisting &&
              !isNew &&
              " Variants for removed values will be deleted when you save."}
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={apply} disabled={draftCount > MAX_VARIANTS}>
              Done
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft(toDraft(options));
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {options.length === 0
              ? "This product has one variant. Add options such as size or color to sell it in several versions."
              : options.map((o) => `${o.name}: ${o.values.join(", ")}`).join(" · ")}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            {options.length ? "Edit options" : "Add options"}
          </Button>
        </div>
      )}
      {errors.options && <p className="text-sm text-destructive">{errors.options}</p>}

      {variants.length > 1 && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="all-prices">Set every price to</Label>
            <MoneyInput
              id="all-prices"
              className="h-9 w-32"
              currency={currency}
              value={allPrice}
              nullable
              onChange={setAllPrice}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={allPrice === null}
            onClick={() =>
              onChange(
                options,
                variants.map((v) => ({ ...v, priceCents: allPrice ?? v.priceCents })),
              )
            }
          >
            Apply to all
          </Button>
        </div>
      )}

      {/* Variants */}
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-2 font-medium">Variant</th>
              <th className="px-2 py-2 font-medium">Price ({currency})</th>
              <th className="px-2 py-2 font-medium">Compare-at</th>
              <th className="px-2 py-2 font-medium">Cost</th>
              <th className="px-2 py-2 font-medium">SKU</th>
              <th className="px-2 py-2 font-medium">Barcode</th>
              <th className="px-2 py-2 font-medium">Weight (g)</th>
              <th className="px-2 py-2 font-medium">Stock</th>
              {images.length > 0 && <th className="px-2 py-2 font-medium">Image</th>}
            </tr>
          </thead>
          <tbody>
            {variants.map((v, i) => {
              const title = variantTitle(options, v.optionValues);
              const label = (field: string) => `${field} for ${title}`;
              return (
                <tr
                  key={v.id ?? `new-${title}`}
                  className="border-t align-top"
                  data-testid="variant-row"
                >
                  <td className="px-2 py-2 font-medium">
                    {title}
                    {rowError(i) && (
                      <p className="text-xs font-normal text-destructive">{rowError(i)}</p>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <MoneyInput
                      aria-label={label("Price")}
                      className="h-8 w-24"
                      currency={currency}
                      value={v.priceCents}
                      onChange={(c) => update(i, { priceCents: c ?? 0 })}
                      aria-invalid={err(i, "priceCents") ? true : undefined}
                      aria-describedby={
                        err(i, "priceCents") ? errorId(`variants.${i}.priceCents`) : undefined
                      }
                    />
                    {err(i, "priceCents") && (
                      <p
                        id={errorId(`variants.${i}.priceCents`)}
                        className="mt-1 text-xs text-destructive"
                      >
                        {err(i, "priceCents")}
                      </p>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <MoneyInput
                      aria-label={label("Compare-at price")}
                      className="h-8 w-24"
                      currency={currency}
                      nullable
                      value={v.compareAtPriceCents}
                      onChange={(c) => update(i, { compareAtPriceCents: c })}
                      aria-invalid={err(i, "compareAtPriceCents") ? true : undefined}
                      aria-describedby={
                        err(i, "compareAtPriceCents")
                          ? errorId(`variants.${i}.compareAtPriceCents`)
                          : undefined
                      }
                    />
                    {err(i, "compareAtPriceCents") && (
                      <p
                        id={errorId(`variants.${i}.compareAtPriceCents`)}
                        className="mt-1 w-40 text-xs text-destructive"
                      >
                        {err(i, "compareAtPriceCents")}
                      </p>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <MoneyInput
                      aria-label={label("Cost")}
                      className="h-8 w-24"
                      currency={currency}
                      nullable
                      value={v.costCents}
                      onChange={(c) => update(i, { costCents: c })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <Input
                      aria-label={label("SKU")}
                      className="h-8 w-32"
                      maxLength={64}
                      value={v.sku}
                      onChange={(e) => update(i, { sku: e.target.value })}
                      aria-invalid={err(i, "sku") ? true : undefined}
                      aria-describedby={err(i, "sku") ? errorId(`variants.${i}.sku`) : undefined}
                    />
                    {err(i, "sku") && (
                      <p
                        id={errorId(`variants.${i}.sku`)}
                        className="mt-1 w-40 text-xs text-destructive"
                      >
                        {err(i, "sku")}
                      </p>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <Input
                      aria-label={label("Barcode")}
                      className="h-8 w-32"
                      maxLength={64}
                      value={v.barcode}
                      onChange={(e) => update(i, { barcode: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <Input
                      aria-label={label("Weight in grams")}
                      className="h-8 w-20"
                      type="number"
                      min={0}
                      step={1}
                      value={v.weightGrams ?? ""}
                      onChange={(e) =>
                        update(i, {
                          weightGrams:
                            e.target.value === ""
                              ? null
                              : Math.max(0, Math.round(Number(e.target.value))),
                        })
                      }
                    />
                  </td>
                  <td className="px-2 py-2">
                    {v.id ? (
                      <div className="grid gap-0.5">
                        <span className="tabular-nums">{v.stock}</span>
                        <Link
                          href={`/admin/inventory/${v.id}`}
                          className="text-xs text-muted-foreground underline underline-offset-2"
                        >
                          Adjust
                        </Link>
                      </div>
                    ) : (
                      <Input
                        aria-label={label("Starting stock")}
                        className="h-8 w-20"
                        type="number"
                        min={0}
                        step={1}
                        value={v.stock}
                        onChange={(e) =>
                          update(i, { stock: Math.max(0, Math.round(Number(e.target.value) || 0)) })
                        }
                      />
                    )}
                  </td>
                  {images.length > 0 && (
                    <td className="px-2 py-2">
                      <select
                        aria-label={label("Image")}
                        className="h-8 w-28 rounded-md border border-input bg-background px-1 text-xs"
                        value={v.imageMediaId ?? ""}
                        onChange={(e) => update(i, { imageMediaId: e.target.value || null })}
                      >
                        <option value="">Main image</option>
                        {images.map((img, n) => (
                          <option key={img.mediaId} value={img.mediaId}>
                            Image {n + 1}
                            {img.alt ? `: ${img.alt.slice(0, 20)}` : ""}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        {isNew || variants.some((v) => !v.id)
          ? "Enter starting stock for new variants. After saving, change stock from the inventory page so every change has a reason."
          : "Stock changes go through the inventory page so every change has a reason in the history."}
      </p>
    </div>
  );
}

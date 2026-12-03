"use client";

import { ShuffleIcon, Trash2Icon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useResetForm } from "@/components/admin/fresh-form";
import { Field, SearchPicker, SELECT } from "@/components/admin/form-fields";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { Panel } from "@/components/admin/page";
import { MoneyInput } from "@/components/admin/products/editor/money-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DiscountType } from "@/lib/checkout/discounts";
import {
  DISCOUNT_TYPE_LABEL,
  DISCOUNT_TYPES,
  describeDiscount,
  generateDiscountCode,
  toDateTimeLocal,
} from "@/lib/marketing/discounts";
import { formatPercent, parsePercent } from "@/lib/settings/commerce";
import {
  deleteDiscountAction,
  saveDiscountAction,
  searchDiscountProductsAction,
} from "@/server/actions/admin/marketing";

export type DiscountFormValue = {
  id: string | null;
  title: string;
  method: "CODE" | "AUTOMATIC";
  code: string;
  type: DiscountType;
  value: number | null;
  target: "ALL" | "PRODUCTS" | "COLLECTIONS";
  products: { id: string; title: string }[];
  collectionIds: string[];
  minSubtotalCents: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  buyQuantity: number | null;
  getQuantity: number | null;
  getDiscountBps: number | null;
  combinesWithOthers: boolean;
  startsAt: string;
  endsAt: string | null;
  isActive: boolean;
};

type ProductHit = { id: string; title: string; status: string };

function countText(n: number | null) {
  return n === null ? "" : String(n);
}
function parseCount(text: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

export function DiscountEditor({
  initial,
  currency,
  locale,
  collections,
}: {
  initial: DiscountFormValue;
  currency: string;
  locale: string;
  collections: { id: string; title: string }[];
}) {
  const router = useRouter();
  const resetForm = useResetForm();
  const formId = useId();
  const [d, setD] = useState(initial);
  const [percentText, setPercentText] = useState(
    initial.type === "PERCENTAGE" && initial.value !== null
      ? formatPercent(initial.value).replace("%", "")
      : "",
  );
  const [getPercentText, setGetPercentText] = useState(
    formatPercent(initial.getDiscountBps ?? 10_000).replace("%", ""),
  );
  const [counts, setCounts] = useState({
    usageLimit: countText(initial.usageLimit),
    perCustomerLimit: countText(initial.perCustomerLimit),
    buyQuantity: countText(initial.buyQuantity ?? 1),
    getQuantity: countText(initial.getQuantity ?? 1),
  });
  const [start, setStart] = useState(toDateTimeLocal(initial.startsAt));
  const [end, setEnd] = useState(toDateTimeLocal(initial.endsAt));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof DiscountFormValue>(key: K, value: DiscountFormValue[K]) =>
    setD((prev) => ({ ...prev, [key]: value }));

  const value =
    d.type === "PERCENTAGE"
      ? parsePercent(percentText)
      : d.type === "FIXED_AMOUNT"
        ? d.value
        : null;
  const summary = describeDiscount(
    {
      ...d,
      value,
      buyQuantity: parseCount(counts.buyQuantity),
      getQuantity: parseCount(counts.getQuantity),
      getDiscountBps: parsePercent(getPercentText),
      productCount: d.products.length,
      collectionCount: d.collectionIds.length,
    },
    { currency, locale },
  );

  function save() {
    const startsAt = start ? new Date(start) : null;
    const endsAt = end ? new Date(end) : null;
    const local: Record<string, string> = {};
    if (d.type === "PERCENTAGE" && value === null) {
      local.value = "Enter a percentage like 15 or 12.5.";
    }
    if (d.type === "BUY_X_GET_Y" && parsePercent(getPercentText) === null) {
      local.getDiscountBps = "Enter a percentage like 100 (free) or 50.";
    }
    if (!startsAt || Number.isNaN(startsAt.getTime())) local.startsAt = "Choose a start date.";
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    startTransition(async () => {
      const r = await saveDiscountAction({
        id: d.id,
        title: d.title,
        method: d.method,
        code: d.method === "CODE" ? d.code : null,
        type: d.type,
        value,
        target: d.target,
        productIds: d.products.map((p) => p.id),
        collectionIds: d.collectionIds,
        minSubtotalCents: d.minSubtotalCents,
        usageLimit: parseCount(counts.usageLimit),
        perCustomerLimit: parseCount(counts.perCustomerLimit),
        buyQuantity: parseCount(counts.buyQuantity),
        getQuantity: parseCount(counts.getQuantity),
        getDiscountBps: parsePercent(getPercentText),
        combinesWithOthers: d.combinesWithOthers,
        startsAt: startsAt!.toISOString(),
        endsAt: endsAt ? endsAt.toISOString() : null,
        isActive: d.isActive,
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(d.id ? "Discount saved." : "Discount created.");
      if (!d.id) {
        startTransition(() => {
          resetForm();
          router.push(`/admin/discounts/${r.data.id}`);
        });
      }
    });
  }

  return (
    <form
      id={formId}
      className="grid grid-cols-1 gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Panel title="Discount">
        <div className="grid gap-4 p-4">
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">How customers get it</legend>
            {(
              [
                ["CODE", "Discount code", "Customers type a code at checkout."],
                [
                  "AUTOMATIC",
                  "Automatic",
                  "Applied at checkout whenever the cart qualifies; no code needed.",
                ],
              ] as const
            ).map(([method, label, help]) => (
              <label key={method} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name={`${formId}-method`}
                  className="mt-1 accent-primary"
                  checked={d.method === method}
                  onChange={() => set("method", method)}
                />
                <span>
                  <span className="font-medium">{label}</span>
                  <span className="block text-muted-foreground">{help}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {d.method === "CODE" && (
            <Field label="Code" error={errors.code}>
              {(id, describedBy) => (
                <div className="flex gap-2">
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    value={d.code}
                    maxLength={32}
                    autoComplete="off"
                    className="font-mono uppercase"
                    placeholder="e.g. SUMMER20"
                    onChange={(e) => set("code", e.target.value.toUpperCase())}
                    aria-invalid={!!errors.code}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => set("code", generateDiscountCode())}
                  >
                    <ShuffleIcon /> Generate
                  </Button>
                </div>
              )}
            </Field>
          )}
          <Field
            label={d.method === "CODE" ? "Internal name" : "Name shown at checkout"}
            error={errors.title}
          >
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                value={d.title}
                maxLength={120}
                placeholder={d.method === "CODE" ? "e.g. Summer newsletter" : "e.g. Summer sale"}
                onChange={(e) => set("title", e.target.value)}
                aria-invalid={!!errors.title}
              />
            )}
          </Field>
        </div>
      </Panel>

      <Panel title="Value">
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Type">
            {(id, describedBy) => (
              <select
                id={id}
                aria-describedby={describedBy}
                className={SELECT}
                value={d.type}
                onChange={(e) => set("type", e.target.value as DiscountType)}
              >
                {DISCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {DISCOUNT_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {d.type === "PERCENTAGE" && (
            <Field label="Percentage off" error={errors.value}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  inputMode="decimal"
                  value={percentText}
                  placeholder="15"
                  onChange={(e) => setPercentText(e.target.value)}
                  aria-invalid={!!errors.value}
                />
              )}
            </Field>
          )}
          {d.type === "FIXED_AMOUNT" && (
            <Field label={`Amount off (${currency})`} error={errors.value}>
              {(id, describedBy) => (
                <MoneyInput
                  id={id}
                  aria-describedby={describedBy}
                  currency={currency}
                  nullable
                  value={d.value}
                  onChange={(cents) => set("value", cents)}
                  aria-invalid={!!errors.value}
                />
              )}
            </Field>
          )}
          {d.type === "BUY_X_GET_Y" && (
            <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
              <Field label="Customer buys" error={errors.buyQuantity}>
                {(id, describedBy) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    inputMode="numeric"
                    value={counts.buyQuantity}
                    onChange={(e) => setCounts((c) => ({ ...c, buyQuantity: e.target.value }))}
                    aria-invalid={!!errors.buyQuantity}
                  />
                )}
              </Field>
              <Field label="…and gets" error={errors.getQuantity}>
                {(id, describedBy) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    inputMode="numeric"
                    value={counts.getQuantity}
                    onChange={(e) => setCounts((c) => ({ ...c, getQuantity: e.target.value }))}
                    aria-invalid={!!errors.getQuantity}
                  />
                )}
              </Field>
              <Field label="At % off (100 = free)" error={errors.getDiscountBps}>
                {(id, describedBy) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    inputMode="decimal"
                    value={getPercentText}
                    onChange={(e) => setGetPercentText(e.target.value)}
                    aria-invalid={!!errors.getDiscountBps}
                  />
                )}
              </Field>
              <p className="text-sm text-muted-foreground sm:col-span-3">
                The cheapest qualifying items are the ones discounted.
              </p>
            </div>
          )}
        </div>
      </Panel>

      {d.type !== "FREE_SHIPPING" && (
        <Panel title="Applies to">
          <div className="grid gap-4 p-4">
            <Field label="Products">
              {(id, describedBy) => (
                <select
                  id={id}
                  aria-describedby={describedBy}
                  className={SELECT}
                  value={d.target}
                  onChange={(e) => set("target", e.target.value as DiscountFormValue["target"])}
                >
                  <option value="ALL">All products</option>
                  <option value="PRODUCTS">Specific products</option>
                  <option value="COLLECTIONS">Specific collections</option>
                </select>
              )}
            </Field>
            {d.target === "PRODUCTS" && (
              <div className="grid gap-2">
                <SearchPicker<ProductHit>
                  label="Add products"
                  placeholder="Search products by title or SKU"
                  keyOf={(p) => p.id}
                  search={async (q) => {
                    const r = await searchDiscountProductsAction(q);
                    return r.ok ? r.data : [];
                  }}
                  render={(p) => (
                    <span>
                      {p.title}
                      {p.status !== "ACTIVE" && (
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({p.status.toLowerCase()})
                        </span>
                      )}
                    </span>
                  )}
                  onPick={(p) =>
                    setD((prev) =>
                      prev.products.some((x) => x.id === p.id)
                        ? prev
                        : { ...prev, products: [...prev.products, { id: p.id, title: p.title }] },
                    )
                  }
                />
                {errors.productIds && (
                  <p className="text-sm text-destructive">{errors.productIds}</p>
                )}
                <ul aria-label="Chosen products" className="divide-y rounded-md border">
                  {d.products.length === 0 ? (
                    <li className="px-3 py-2 text-sm text-muted-foreground">
                      No products chosen yet.
                    </li>
                  ) : (
                    d.products.map((p) => (
                      <li key={p.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                        <span className="flex-1">{p.title}</span>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Remove ${p.title}`}
                          onClick={() =>
                            set(
                              "products",
                              d.products.filter((x) => x.id !== p.id),
                            )
                          }
                        >
                          <XIcon />
                        </Button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}
            {d.target === "COLLECTIONS" && (
              <fieldset className="grid gap-2">
                <legend className="sr-only">Collections</legend>
                {collections.length === 0 ? (
                  <p className="text-sm text-muted-foreground">This store has no collections.</p>
                ) : (
                  <div className="grid max-h-64 gap-1.5 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
                    {collections.map((c) => (
                      <Checkbox
                        key={c.id}
                        checked={d.collectionIds.includes(c.id)}
                        onChange={(on) =>
                          set(
                            "collectionIds",
                            on
                              ? [...d.collectionIds, c.id]
                              : d.collectionIds.filter((x) => x !== c.id),
                          )
                        }
                      >
                        {c.title}
                      </Checkbox>
                    ))}
                  </div>
                )}
                {errors.collectionIds && (
                  <p className="text-sm text-destructive">{errors.collectionIds}</p>
                )}
              </fieldset>
            )}
          </div>
        </Panel>
      )}

      <Panel title="Requirements and limits">
        <div className="grid gap-4 p-4 sm:grid-cols-3">
          <Field label={`Minimum order (${currency})`} error={errors.minSubtotalCents}>
            {(id, describedBy) => (
              <MoneyInput
                id={id}
                aria-describedby={describedBy}
                currency={currency}
                nullable
                placeholder="None"
                value={d.minSubtotalCents}
                onChange={(cents) => set("minSubtotalCents", cents === 0 ? null : cents)}
              />
            )}
          </Field>
          <Field label="Total uses" error={errors.usageLimit}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                inputMode="numeric"
                placeholder="Unlimited"
                value={counts.usageLimit}
                onChange={(e) => setCounts((c) => ({ ...c, usageLimit: e.target.value }))}
                aria-invalid={!!errors.usageLimit}
              />
            )}
          </Field>
          <Field label="Uses per customer" error={errors.perCustomerLimit}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                inputMode="numeric"
                placeholder="Unlimited"
                value={counts.perCustomerLimit}
                onChange={(e) => setCounts((c) => ({ ...c, perCustomerLimit: e.target.value }))}
                aria-invalid={!!errors.perCustomerLimit}
              />
            )}
          </Field>
          <div className="sm:col-span-3">
            <Checkbox checked={d.combinesWithOthers} onChange={(v) => set("combinesWithOthers", v)}>
              Can be combined with another discount (a code plus an automatic discount, when both
              allow it). Free shipping always combines.
            </Checkbox>
          </div>
        </div>
      </Panel>

      <Panel title="Active dates">
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Starts" error={errors.startsAt}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="datetime-local"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                aria-invalid={!!errors.startsAt}
              />
            )}
          </Field>
          <Field label="Ends (optional)" error={errors.endsAt}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="datetime-local"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                aria-invalid={!!errors.endsAt}
              />
            )}
          </Field>
          <div className="sm:col-span-2">
            <Checkbox checked={d.isActive} onChange={(v) => set("isActive", v)}>
              Turned on (turn it off to pause the discount without deleting it)
            </Checkbox>
          </div>
        </div>
      </Panel>

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
        <p className="mr-auto text-sm" aria-live="polite">
          <span className="text-muted-foreground">Summary: </span>
          {summary}
        </p>
        {d.id && (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="outline" disabled={pending}>
                <Trash2Icon /> Delete
              </Button>
            }
            title="Delete this discount?"
            description="Customers can no longer use it. Past orders keep the discount they got. To pause it instead, turn it off."
            confirmLabel="Delete discount"
            onConfirm={async () => {
              const r = await deleteDiscountAction(d.id!);
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              toast.success("Discount deleted.");
              router.push("/admin/discounts");
            }}
          />
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : d.id ? "Save discount" : "Create discount"}
        </Button>
      </div>
    </form>
  );
}

"use client";

import { MinusIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Panel } from "@/components/admin/page";
import { MoneyInput } from "@/components/admin/products/editor/money-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REGIONS, type CountryCode } from "@/lib/account/countries";
import { formatMoney } from "@/lib/money/money";
import type { DraftShipping } from "@/lib/orders/draft";
import {
  previewDraftAction,
  saveDraftAction,
  searchCustomersAction,
  searchVariantsAction,
  type DraftPreview,
} from "@/server/actions/admin/orders";
import type { VariantSearchResult } from "@/server/admin/orders/queries";

export type DraftLine = {
  variantId: string;
  quantity: number;
  title: string;
  variantTitle: string | null;
  sku: string | null;
  priceCents: number;
  stock: number;
  allowBackorder: boolean;
  imageUrl: string | null;
};

export type DraftAddress = {
  firstName: string;
  lastName: string;
  company: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone: string;
};

export type DraftEditorValue = {
  orderId: string | null;
  customerId: string | null;
  customerLabel: string | null;
  email: string;
  lines: DraftLine[];
  address: DraftAddress;
  shipping: DraftShipping;
  discountCents: number;
  discountReason: string;
  customerNote: string;
};

type CustomerResult =
  Awaited<ReturnType<typeof searchCustomersAction>> extends infer R
    ? R extends { ok: true; data: infer D }
      ? D extends (infer C)[]
        ? C
        : never
      : never
    : never;

/** Debounced search box with a results list (customers, products). */
function SearchPicker<T>({
  label,
  placeholder,
  search,
  render,
  onPick,
  keyOf,
}: {
  label: string;
  placeholder: string;
  search: (q: string) => Promise<T[]>;
  render: (item: T) => React.ReactNode;
  onPick: (item: T) => void;
  keyOf: (item: T) => string;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<T[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const searchRef = useRef(search);
  useEffect(() => {
    searchRef.current = search;
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="relative">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        id={id}
        type="search"
        autoComplete="off"
        value={q}
        placeholder={placeholder}
        className="pl-8"
        onChange={(e) => {
          const value = e.target.value;
          setQ(value);
          clearTimeout(timer.current);
          if (value.trim().length < 2) {
            setResults(null);
            return;
          }
          timer.current = setTimeout(async () => setResults(await searchRef.current(value)), 250);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setResults(null);
        }}
      />
      {results && (
        <ul
          role="listbox"
          aria-label={`${label} results`}
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {results.length === 0 ? (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">No matches</li>
          ) : (
            results.map((item) => (
              <li key={keyOf(item)} role="option" aria-selected={false}>
                <button
                  type="button"
                  className="w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    onPick(item);
                    setQ("");
                    setResults(null);
                  }}
                >
                  {render(item)}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function Field({
  label,
  error,
  children,
  className,
}: {
  label: string;
  error?: string;
  children: (id: string) => React.ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`grid gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

const SELECT = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

export function DraftEditor({
  initial,
  countries,
  currency,
  locale,
}: {
  initial: DraftEditorValue;
  countries: { code: string; name: string }[];
  currency: string;
  locale: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<DraftPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [dirty, setDirty] = useState(false);
  const money = (cents: number) => formatMoney(cents, currency, locale);

  const update = (patch: Partial<DraftEditorValue>) => {
    setValue((v) => ({ ...v, ...patch }));
    setDirty(true);
  };
  const setAddress = (patch: Partial<DraftAddress>) =>
    update({ address: { ...value.address, ...patch } });

  const regions = REGIONS[value.address.country as CountryCode];

  // Unsaved changes: warn before leaving the page.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Live totals: shipping and tax depend on the destination.
  const previewKey = JSON.stringify({
    lines: value.lines.map((l) => [l.variantId, l.quantity]),
    country: value.address.country,
    region: value.address.region,
    shipping: value.shipping,
    discount: value.discountCents,
  });
  useEffect(() => {
    if (value.lines.length === 0 || !value.address.country) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await previewDraftAction({
        lines: value.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        shippingAddress: { country: value.address.country, region: value.address.region || null },
        shipping: value.shipping,
        discountCents: value.discountCents,
        discountReason: value.discountReason || null,
      });
      if (cancelled) return;
      if (result.ok) {
        setPreview(result.data);
        setPreviewError(null);
        // No store rate chosen yet (or it doesn't cover the new address): take the first one.
        const first = result.data.shippingOptions[0];
        setValue((v) =>
          v.shipping.kind === "rate" &&
          first &&
          !result.data.shippingOptions.some(
            (o) => v.shipping.kind === "rate" && o.id === v.shipping.rateId,
          )
            ? { ...v, shipping: { kind: "rate", rateId: first.id } }
            : v,
        );
      } else {
        setPreviewError(result.error);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- previewKey captures the inputs
  }, [previewKey]);

  const options = preview?.shippingOptions ?? [];

  const addLine = (v: VariantSearchResult) => {
    const existing = value.lines.find((l) => l.variantId === v.id);
    update({
      lines: existing
        ? value.lines.map((l) => (l.variantId === v.id ? { ...l, quantity: l.quantity + 1 } : l))
        : [
            ...value.lines,
            {
              variantId: v.id,
              quantity: 1,
              title: v.title,
              variantTitle: v.variantTitle,
              sku: v.sku,
              priceCents: v.priceCents,
              stock: v.stock,
              allowBackorder: v.allowBackorder,
              imageUrl: v.imageUrl,
            },
          ],
    });
  };

  const setQuantity = (variantId: string, quantity: number) =>
    update({
      lines: value.lines.map((l) =>
        l.variantId === variantId ? { ...l, quantity: Math.max(1, Math.min(9_999, quantity)) } : l,
      ),
    });

  const pickCustomer = (c: CustomerResult) => {
    const a = c.addresses[0];
    update({
      customerId: c.id,
      customerLabel: c.name ?? c.email,
      email: c.email,
      address: a
        ? {
            firstName: a.firstName,
            lastName: a.lastName,
            company: a.company ?? "",
            line1: a.line1,
            line2: a.line2 ?? "",
            city: a.city,
            region: a.region ?? "",
            postalCode: a.postalCode,
            country: a.country,
            phone: a.phone ?? c.phone ?? "",
          }
        : {
            ...value.address,
            firstName: c.name?.split(" ")[0] ?? value.address.firstName,
            lastName: c.name?.split(" ").slice(1).join(" ") ?? value.address.lastName,
            phone: c.phone ?? value.address.phone,
          },
    });
  };

  const save = () =>
    startSaving(async () => {
      const result = await saveDraftAction({
        orderId: value.orderId,
        customerId: value.customerId,
        email: value.email,
        lines: value.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        shippingAddress: {
          ...value.address,
          company: value.address.company || null,
          line2: value.address.line2 || null,
          region: value.address.region || null,
          phone: value.address.phone || null,
        },
        shipping: value.shipping,
        discountCents: value.discountCents,
        discountReason: value.discountReason,
        customerNote: value.customerNote,
      });
      if (result.ok) {
        setDirty(false);
        setErrors({});
        toast.success(value.orderId ? "Draft saved." : "Draft created.");
        router.push(`/admin/orders/${result.data.number}`);
      } else {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
      }
    });

  const err = (key: string) => errors[key] ?? errors[`shippingAddress.${key}`];
  const subtotal = value.lines.reduce((n, l) => n + l.priceCents * l.quantity, 0);

  return (
    <form
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid min-w-0 gap-6 self-start">
        <Panel title="Products">
          <div className="grid gap-3 p-4">
            <SearchPicker<VariantSearchResult>
              label="Find products"
              placeholder="Search products by name or SKU"
              search={async (q) => {
                const r = await searchVariantsAction(q);
                return r.ok ? r.data : [];
              }}
              keyOf={(v) => v.id}
              onPick={addLine}
              render={(v) => (
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate">{v.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[v.variantTitle, v.sku, `${v.stock} in stock`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="tabular-nums">{money(v.priceCents)}</span>
                </span>
              )}
            />
            {errors.lines && <p className="text-sm text-destructive">{errors.lines}</p>}
            {value.lines.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Search above to add products.
              </p>
            ) : (
              <ul className="divide-y rounded-md border">
                {value.lines.map((line) => {
                  const short = !line.allowBackorder && line.quantity > line.stock;
                  return (
                    <li
                      key={line.variantId}
                      className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
                    >
                      <div className="relative size-10 shrink-0 overflow-hidden rounded border bg-muted">
                        {line.imageUrl && (
                          <Image
                            src={line.imageUrl}
                            alt=""
                            fill
                            sizes="40px"
                            className="object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{line.title}</p>
                        <p
                          className={`text-xs ${short ? "text-destructive" : "text-muted-foreground"}`}
                        >
                          {[line.variantTitle, money(line.priceCents), `${line.stock} in stock`]
                            .filter(Boolean)
                            .join(" · ")}
                          {short ? " · not enough stock to place this order" : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="size-8"
                          aria-label={`One fewer ${line.title}`}
                          onClick={() => setQuantity(line.variantId, line.quantity - 1)}
                        >
                          <MinusIcon />
                        </Button>
                        <Input
                          type="number"
                          min={1}
                          value={line.quantity}
                          aria-label={`Quantity of ${line.title}`}
                          onChange={(e) =>
                            setQuantity(line.variantId, Math.floor(Number(e.target.value) || 1))
                          }
                          className="h-8 w-16 text-center"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="size-8"
                          aria-label={`One more ${line.title}`}
                          onClick={() => setQuantity(line.variantId, line.quantity + 1)}
                        >
                          <PlusIcon />
                        </Button>
                      </div>
                      <p className="w-20 text-right tabular-nums">
                        {money(line.priceCents * line.quantity)}
                      </p>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        aria-label={`Remove ${line.title}`}
                        onClick={() =>
                          update({
                            lines: value.lines.filter((l) => l.variantId !== line.variantId),
                          })
                        }
                      >
                        <Trash2Icon />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Panel>

        <Panel title="Customer">
          <div className="grid gap-4 p-4">
            {value.customerId ? (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                Existing customer: <strong>{value.customerLabel}</strong>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() => update({ customerId: null, customerLabel: null })}
                >
                  Change
                </Button>
              </p>
            ) : (
              <SearchPicker<CustomerResult>
                label="Find a customer"
                placeholder="Search existing customers by name or email"
                search={async (q) => {
                  const r = await searchCustomersAction(q);
                  return r.ok ? r.data : [];
                }}
                keyOf={(c) => c.id}
                onPick={pickCustomer}
                render={(c) => (
                  <span>
                    <span className="block">{c.name ?? c.email}</span>
                    {c.name && (
                      <span className="block text-xs text-muted-foreground">{c.email}</span>
                    )}
                  </span>
                )}
              />
            )}
            <Field label="Email" error={err("email")}>
              {(id) => (
                <Input
                  id={id}
                  type="email"
                  value={value.email}
                  onChange={(e) => update({ email: e.target.value })}
                  aria-invalid={!!err("email")}
                />
              )}
            </Field>
          </div>
        </Panel>

        <Panel title="Shipping address">
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            <Field label="Country" error={err("country")} className="sm:col-span-2">
              {(id) => (
                <select
                  id={id}
                  className={SELECT}
                  value={value.address.country}
                  onChange={(e) => setAddress({ country: e.target.value, region: "" })}
                >
                  <option value="">Choose…</option>
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {(
              [
                ["firstName", "First name"],
                ["lastName", "Last name"],
                ["company", "Company (optional)"],
                ["phone", "Phone (optional)"],
                ["line1", "Address"],
                ["line2", "Apartment, suite… (optional)"],
                ["city", "City"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={label} error={err(key)}>
                {(id) => (
                  <Input
                    id={id}
                    value={value.address[key]}
                    onChange={(e) => setAddress({ [key]: e.target.value })}
                    aria-invalid={!!err(key)}
                  />
                )}
              </Field>
            ))}
            <Field label={regions ? "State / province" : "Region (optional)"} error={err("region")}>
              {(id) =>
                regions ? (
                  <select
                    id={id}
                    className={SELECT}
                    value={value.address.region}
                    onChange={(e) => setAddress({ region: e.target.value })}
                  >
                    <option value="">Choose…</option>
                    {regions.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={id}
                    value={value.address.region}
                    onChange={(e) => setAddress({ region: e.target.value })}
                  />
                )
              }
            </Field>
            <Field label="Postal code" error={err("postalCode")}>
              {(id) => (
                <Input
                  id={id}
                  value={value.address.postalCode}
                  onChange={(e) => setAddress({ postalCode: e.target.value })}
                  aria-invalid={!!err("postalCode")}
                />
              )}
            </Field>
          </div>
        </Panel>

        <Panel title="Note for the customer">
          <div className="p-4">
            <Label htmlFor="draft-note" className="sr-only">
              Note for the customer
            </Label>
            <Textarea
              id="draft-note"
              value={value.customerNote}
              maxLength={1_000}
              rows={2}
              placeholder="Shown on the order, like a note at checkout (optional)."
              onChange={(e) => update({ customerNote: e.target.value })}
            />
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 self-start lg:sticky lg:top-20">
        <Panel title="Shipping">
          <fieldset className="grid gap-2 p-4 text-sm">
            <legend className="sr-only">Shipping method</legend>
            {!value.address.country ? (
              <p className="text-muted-foreground">Choose a country to see shipping rates.</p>
            ) : options.length === 0 && preview ? (
              <p className="text-muted-foreground">No store rates cover this address.</p>
            ) : null}
            {options.map((o) => (
              <label key={o.id} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="shipping"
                  className="accent-primary"
                  checked={value.shipping.kind === "rate" && value.shipping.rateId === o.id}
                  onChange={() => update({ shipping: { kind: "rate", rateId: o.id } })}
                />
                <span className="flex-1">{o.name}</span>
                <span className="tabular-nums">
                  {o.priceCents === 0 ? "Free" : money(o.priceCents)}
                </span>
              </label>
            ))}
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="shipping"
                className="accent-primary"
                checked={value.shipping.kind === "custom"}
                onChange={() =>
                  update({ shipping: { kind: "custom", name: "Shipping", amountCents: 0 } })
                }
              />
              Custom price
            </label>
            {value.shipping.kind === "custom" && (
              <div className="grid grid-cols-[1fr_7rem] gap-2 pl-6">
                <Input
                  aria-label="Shipping method name"
                  value={value.shipping.name}
                  maxLength={80}
                  onChange={(e) =>
                    value.shipping.kind === "custom" &&
                    update({ shipping: { ...value.shipping, name: e.target.value } })
                  }
                />
                <MoneyInput
                  aria-label="Shipping price"
                  currency={currency}
                  value={value.shipping.amountCents}
                  onChange={(cents) =>
                    value.shipping.kind === "custom" &&
                    update({ shipping: { ...value.shipping, amountCents: cents ?? 0 } })
                  }
                />
              </div>
            )}
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="shipping"
                className="accent-primary"
                checked={value.shipping.kind === "none"}
                onChange={() => update({ shipping: { kind: "none" } })}
              />
              No shipping (pickup, hand delivery)
            </label>
            {errors.shipping && <p className="text-destructive">{errors.shipping}</p>}
          </fieldset>
        </Panel>

        <Panel title="Summary">
          <div className="grid gap-4 p-4 text-sm">
            <div className="grid grid-cols-[1fr_7rem] items-end gap-2">
              <Field label="Discount reason (optional)">
                {(id) => (
                  <Input
                    id={id}
                    value={value.discountReason}
                    maxLength={80}
                    placeholder="e.g. Friends & family"
                    onChange={(e) => update({ discountReason: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Discount">
                {(id) => (
                  <MoneyInput
                    id={id}
                    currency={currency}
                    value={value.discountCents}
                    onChange={(cents) => update({ discountCents: cents ?? 0 })}
                  />
                )}
              </Field>
            </div>
            <dl
              className="grid gap-1.5 [&_dd]:tabular-nums [&>div]:flex [&>div]:justify-between"
              aria-live="polite"
            >
              <div>
                <dt>Subtotal</dt>
                <dd>{money(preview?.subtotalCents ?? subtotal)}</dd>
              </div>
              {(preview?.discountCents ?? 0) > 0 && (
                <div>
                  <dt>Discount</dt>
                  <dd>−{money(preview!.discountCents)}</dd>
                </div>
              )}
              <div>
                <dt>Shipping</dt>
                <dd>{preview ? money(preview.shippingCents) : "—"}</dd>
              </div>
              <div>
                <dt>
                  {preview?.pricesIncludeTax ? "Includes tax" : "Tax"}
                  {preview?.taxName ? ` (${preview.taxName})` : ""}
                </dt>
                <dd>{preview ? money(preview.taxCents) : "—"}</dd>
              </div>
              <div className="border-t pt-1.5 text-base font-semibold">
                <dt>Total</dt>
                <dd data-testid="draft-total">{preview ? money(preview.totalCents) : "—"}</dd>
              </div>
            </dl>
            {previewError && value.lines.length > 0 && (
              <p className="text-muted-foreground">{previewError}</p>
            )}
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : value.orderId ? "Save draft" : "Create draft"}
            </Button>
            <p className="text-xs text-muted-foreground">
              Drafts don&apos;t hold stock. Next, send the customer a payment link or record a
              payment.
            </p>
          </div>
        </Panel>
      </div>
    </form>
  );
}

"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState, Panel, ToneBadge } from "@/components/admin/page";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { MoneyInput } from "@/components/admin/products/editor/money-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/money/money";
import { SHIPPING_RATE_TYPE_LABEL, SHIPPING_RATE_TYPES } from "@/lib/settings/commerce";
import {
  deleteShippingRateAction,
  deleteShippingZoneAction,
  saveShippingRateAction,
  saveShippingZoneAction,
} from "@/server/actions/admin/settings";

type RateType = (typeof SHIPPING_RATE_TYPES)[number];

export type ShippingRateRow = {
  id: string;
  name: string;
  type: RateType;
  priceCents: number;
  minValue: number | null;
  maxValue: number | null;
  freeAboveCents: number | null;
  isActive: boolean;
};
export type ShippingZoneRow = {
  id: string;
  name: string;
  areas: string[];
  areaNames: string[];
  rates: ShippingRateRow[];
};

type Editing =
  | { kind: "zone"; zone: ShippingZoneRow | null }
  | { kind: "rate"; zoneId: string; zoneName: string; rate: ShippingRateRow | null }
  | null;

export function ShippingSettings({
  zones,
  currency,
  locale,
}: {
  zones: ShippingZoneRow[];
  currency: string;
  locale: string;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const money = (cents: number) => formatMoney(cents, currency, locale);

  const condition = (rate: ShippingRateRow) => {
    const fmt = (v: number) =>
      rate.type === "WEIGHT_BASED" ? `${(v / 1000).toLocaleString(locale)} kg` : money(v);
    if (rate.type !== "WEIGHT_BASED" && rate.type !== "PRICE_BASED") return null;
    if (rate.minValue !== null && rate.maxValue !== null)
      return `${fmt(rate.minValue)} – ${fmt(rate.maxValue)}`;
    if (rate.minValue !== null) return `${fmt(rate.minValue)} and up`;
    if (rate.maxValue !== null) return `Up to ${fmt(rate.maxValue)}`;
    return "Any";
  };

  return (
    <div className="grid gap-6">
      <div className="flex justify-end">
        <Button onClick={() => setEditing({ kind: "zone", zone: null })}>
          <PlusIcon /> Add zone
        </Button>
      </div>
      {zones.length === 0 ? (
        <Panel>
          <EmptyState
            title="No shipping zones"
            description="Add a zone (the countries or regions you ship to) and give it at least one rate. Customers can only check out to places a zone covers."
          />
        </Panel>
      ) : (
        zones.map((zone) => (
          <Panel
            key={zone.id}
            title={zone.name}
            description={zone.areaNames.join(", ")}
            actions={
              <div className="flex shrink-0 gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Edit zone ${zone.name}`}
                  onClick={() => setEditing({ kind: "zone", zone })}
                >
                  <PencilIcon />
                </Button>
                <ConfirmDialog
                  trigger={
                    <Button size="icon" variant="ghost" aria-label={`Delete zone ${zone.name}`}>
                      <Trash2Icon />
                    </Button>
                  }
                  title={`Delete “${zone.name}”?`}
                  description="Its rates are deleted too, and customers in these places can't check out until another zone covers them."
                  confirmLabel="Delete zone"
                  onConfirm={async () => {
                    const r = await deleteShippingZoneAction(zone.id);
                    if (r.ok) toast.success("Zone deleted.");
                    else toast.error(r.error);
                  }}
                />
              </div>
            }
          >
            {zone.rates.length === 0 ? (
              <p className="px-4 py-3 text-sm text-destructive">
                No rates yet: customers here can&apos;t check out.
              </p>
            ) : (
              <ul className="divide-y">
                {zone.rates.map((rate) => (
                  <li
                    key={rate.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {rate.name} {!rate.isActive && <ToneBadge tone="muted">Off</ToneBadge>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[
                          SHIPPING_RATE_TYPE_LABEL[rate.type],
                          condition(rate),
                          rate.freeAboveCents !== null && `free from ${money(rate.freeAboveCents)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <span className="tabular-nums">
                      {rate.priceCents === 0 ? "Free" : money(rate.priceCents)}
                    </span>
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Edit rate ${rate.name}`}
                        onClick={() =>
                          setEditing({ kind: "rate", zoneId: zone.id, zoneName: zone.name, rate })
                        }
                      >
                        <PencilIcon />
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete rate ${rate.name}`}
                          >
                            <Trash2Icon />
                          </Button>
                        }
                        title={`Delete “${rate.name}”?`}
                        description="Orders already placed keep their shipping cost."
                        confirmLabel="Delete rate"
                        onConfirm={async () => {
                          const r = await deleteShippingRateAction(rate.id);
                          if (r.ok) toast.success("Rate deleted.");
                          else toast.error(r.error);
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="border-t px-4 py-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setEditing({ kind: "rate", zoneId: zone.id, zoneName: zone.name, rate: null })
                }
              >
                <PlusIcon /> Add rate
              </Button>
            </div>
          </Panel>
        ))
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {editing?.kind === "zone" && (
            <ZoneForm
              key={editing.zone?.id ?? "new"}
              zone={editing.zone}
              onDone={() => setEditing(null)}
            />
          )}
          {editing?.kind === "rate" && (
            <RateForm
              key={editing.rate?.id ?? "new"}
              zoneId={editing.zoneId}
              zoneName={editing.zoneName}
              rate={editing.rate}
              currency={currency}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ZoneForm({ zone, onDone }: { zone: ShippingZoneRow | null; onDone: () => void }) {
  const id = useId();
  const [name, setName] = useState(zone?.name ?? "");
  const [areas, setAreas] = useState(zone?.areas.join(", ") ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  return (
    <>
      <DialogHeader>
        <DialogTitle>{zone ? "Edit zone" : "Add a shipping zone"}</DialogTitle>
        <DialogDescription>
          A zone is a group of places that share the same rates. A region (US-CA) takes priority
          over its whole country (US).
        </DialogDescription>
      </DialogHeader>
      <form
        id={id}
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const r = await saveShippingZoneAction({ id: zone?.id ?? null, name, areas });
            if (r.ok) {
              toast.success(zone ? "Zone saved." : "Zone added. Now add a rate to it.");
              onDone();
            } else setErrors(r.fieldErrors ?? { form: r.error });
          });
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={80}
            placeholder="e.g. Domestic, Europe"
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? `${id}-name-error` : undefined}
          />
          {errors.name && (
            <p id={`${id}-name-error`} className="text-sm text-destructive">
              {errors.name}
            </p>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-areas`}>Countries and regions</Label>
          <Textarea
            id={`${id}-areas`}
            value={areas}
            rows={3}
            placeholder="US, CA or DE, FR, IT, US-CA"
            onChange={(e) => setAreas(e.target.value)}
            aria-invalid={!!errors.areas}
            aria-describedby={
              errors.areas ? `${id}-areas-help ${id}-areas-error` : `${id}-areas-help`
            }
          />
          <p id={`${id}-areas-help`} className="text-xs text-muted-foreground">
            Two-letter country codes (US, GB, DE) or US/Canadian/Australian states (US-CA, CA-ON),
            separated by commas.
          </p>
          {errors.areas && (
            <p id={`${id}-areas-error`} className="text-sm text-destructive">
              {errors.areas}
            </p>
          )}
        </div>
        {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
      </form>
      <DialogFooter>
        <Button variant="outline" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" form={id} disabled={pending}>
          {pending ? "Saving…" : "Save zone"}
        </Button>
      </DialogFooter>
    </>
  );
}

function RateForm({
  zoneId,
  zoneName,
  rate,
  currency,
  onDone,
}: {
  zoneId: string;
  zoneName: string;
  rate: ShippingRateRow | null;
  currency: string;
  onDone: () => void;
}) {
  const id = useId();
  const [form, setForm] = useState({
    name: rate?.name ?? "",
    type: rate?.type ?? ("FLAT" as RateType),
    priceCents: rate?.priceCents ?? 0,
    minValue: rate?.minValue ?? null,
    maxValue: rate?.maxValue ?? null,
    freeAboveCents: rate?.freeAboveCents ?? null,
    isActive: rate?.isActive ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const grams = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v) * 1000)));

  return (
    <>
      <DialogHeader>
        <DialogTitle>{rate ? "Edit rate" : "Add a rate"}</DialogTitle>
        <DialogDescription>
          In {zoneName}. Customers choose between the rates their order qualifies for.
        </DialogDescription>
      </DialogHeader>
      <form
        id={id}
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const r = await saveShippingRateAction({ ...form, id: rate?.id ?? null, zoneId });
            if (r.ok) {
              toast.success("Rate saved.");
              onDone();
            } else setErrors(r.fieldErrors ?? { form: r.error });
          });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-name`}>Name shown at checkout</Label>
            <Input
              id={`${id}-name`}
              value={form.name}
              maxLength={80}
              placeholder="e.g. Standard (3–5 days)"
              onChange={(e) => set({ name: e.target.value })}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? `${id}-name-error` : undefined}
            />
            {errors.name && (
              <p id={`${id}-name-error`} className="text-sm text-destructive">
                {errors.name}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-type`}>Type</Label>
            <select
              id={`${id}-type`}
              value={form.type}
              onChange={(e) =>
                set({ type: e.target.value as RateType, minValue: null, maxValue: null })
              }
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            >
              {SHIPPING_RATE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SHIPPING_RATE_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-price`}>Price</Label>
          <MoneyInput
            id={`${id}-price`}
            currency={currency}
            value={form.priceCents}
            onChange={(cents) => set({ priceCents: cents ?? 0 })}
            className="w-40"
          />
        </div>
        {form.type === "WEIGHT_BASED" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-min`}>Order weight from (kg)</Label>
              <Input
                id={`${id}-min`}
                inputMode="decimal"
                defaultValue={form.minValue === null ? "" : form.minValue / 1000}
                onChange={(e) => set({ minValue: grams(e.target.value) })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-max`}>Up to (kg)</Label>
              <Input
                id={`${id}-max`}
                inputMode="decimal"
                defaultValue={form.maxValue === null ? "" : form.maxValue / 1000}
                onChange={(e) => set({ maxValue: grams(e.target.value) })}
                aria-invalid={!!errors.maxValue}
                aria-describedby={errors.maxValue ? `${id}-maxValue-error` : undefined}
              />
              {errors.maxValue && (
                <p id={`${id}-maxValue-error`} className="text-sm text-destructive">
                  {errors.maxValue}
                </p>
              )}
            </div>
          </div>
        )}
        {form.type === "PRICE_BASED" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-min`}>Order total from</Label>
              <MoneyInput
                id={`${id}-min`}
                currency={currency}
                nullable
                value={form.minValue}
                onChange={(cents) => set({ minValue: cents })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-max`}>Up to</Label>
              <MoneyInput
                id={`${id}-max`}
                currency={currency}
                nullable
                value={form.maxValue}
                onChange={(cents) => set({ maxValue: cents })}
                aria-invalid={!!errors.maxValue}
                aria-describedby={errors.maxValue ? `${id}-maxValue-error` : undefined}
              />
              {errors.maxValue && (
                <p id={`${id}-maxValue-error`} className="text-sm text-destructive">
                  {errors.maxValue}
                </p>
              )}
            </div>
          </div>
        )}
        {form.type !== "LOCAL_PICKUP" && (
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-free`}>Free when the order reaches (optional)</Label>
            <MoneyInput
              id={`${id}-free`}
              currency={currency}
              nullable
              value={form.freeAboveCents}
              onChange={(cents) => set({ freeAboveCents: cents })}
              className="w-40"
              placeholder="No threshold"
            />
          </div>
        )}
        <Checkbox checked={form.isActive} onChange={(isActive) => set({ isActive })}>
          Offer this rate at checkout
        </Checkbox>
        {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
      </form>
      <DialogFooter>
        <Button variant="outline" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" form={id} disabled={pending}>
          {pending ? "Saving…" : "Save rate"}
        </Button>
      </DialogFooter>
    </>
  );
}

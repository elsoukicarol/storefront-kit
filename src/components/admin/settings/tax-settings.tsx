"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState, Panel, ToneBadge } from "@/components/admin/page";
import { Checkbox } from "@/components/admin/orders/order-actions";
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
import { REGIONS, type CountryCode } from "@/lib/account/countries";
import { formatPercent, parsePercent } from "@/lib/settings/commerce";
import {
  deleteTaxRateAction,
  saveTaxRateAction,
  setPricesIncludeTaxAction,
} from "@/server/actions/admin/settings";

export type TaxRateRow = {
  id: string;
  name: string;
  country: string;
  region: string | null;
  place: string;
  rateBps: number;
  appliesToShipping: boolean;
  isActive: boolean;
};

const SELECT = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

export function TaxSettings({
  rates,
  pricesIncludeTax,
  countries,
}: {
  rates: TaxRateRow[];
  pricesIncludeTax: boolean;
  countries: { code: string; name: string }[];
}) {
  const [editing, setEditing] = useState<TaxRateRow | "new" | null>(null);
  const [inclusive, setInclusive] = useState(pricesIncludeTax);
  const [pending, startTransition] = useTransition();

  return (
    <div className="grid gap-6">
      <Panel title="How prices are entered">
        <fieldset className="grid gap-3 p-4 text-sm" disabled={pending}>
          <legend className="sr-only">Prices include tax</legend>
          {(
            [
              [
                false,
                "Prices exclude tax",
                "Tax is added at checkout (common in the US and Canada).",
              ],
              [
                true,
                "Prices include tax",
                "The price shown is what customers pay; tax is part of it (common in Europe, UK and Australia).",
              ],
            ] as const
          ).map(([value, label, help]) => (
            <label key={label} className="flex items-start gap-2">
              <input
                type="radio"
                name="prices-include-tax"
                className="mt-1 accent-primary"
                checked={inclusive === value}
                onChange={() =>
                  startTransition(async () => {
                    const previous = inclusive;
                    setInclusive(value);
                    const r = await setPricesIncludeTaxAction(value);
                    if (r.ok) toast.success("Saved. New checkouts use this setting.");
                    else {
                      setInclusive(previous);
                      toast.error(r.error);
                    }
                  })
                }
              />
              <span>
                <span className="font-medium">{label}</span>
                <span className="block text-muted-foreground">{help}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </Panel>

      <Panel
        title="Tax rates"
        description="A state or province rate replaces its country's rate. Places without a rate are tax-free."
        actions={
          <Button size="sm" onClick={() => setEditing("new")}>
            <PlusIcon /> Add rate
          </Button>
        }
      >
        {rates.length === 0 ? (
          <EmptyState
            title="No tax rates"
            description="Add the rates you need to charge, by country or state."
          />
        ) : (
          <ul className="divide-y">
            {rates.map((rate) => (
              <li
                key={rate.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {rate.place} {!rate.isActive && <ToneBadge tone="muted">Off</ToneBadge>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {rate.name}
                    {rate.appliesToShipping ? " · also on shipping" : ""}
                  </p>
                </div>
                <span className="tabular-nums">{formatPercent(rate.rateBps)}</span>
                <div className="flex gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Edit ${rate.place} rate`}
                    onClick={() => setEditing(rate)}
                  >
                    <PencilIcon />
                  </Button>
                  <ConfirmDialog
                    trigger={
                      <Button size="icon" variant="ghost" aria-label={`Delete ${rate.place} rate`}>
                        <Trash2Icon />
                      </Button>
                    }
                    title={`Delete the ${rate.place} rate?`}
                    description="New orders there won't be charged this tax. Past orders keep theirs."
                    confirmLabel="Delete rate"
                    onConfirm={async () => {
                      const r = await deleteTaxRateAction(rate.id);
                      if (r.ok) toast.success("Tax rate deleted.");
                      else toast.error(r.error);
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          {editing && (
            <TaxRateForm
              key={editing === "new" ? "new" : editing.id}
              rate={editing === "new" ? null : editing}
              countries={countries}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TaxRateForm({
  rate,
  countries,
  onDone,
}: {
  rate: TaxRateRow | null;
  countries: { code: string; name: string }[];
  onDone: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(rate?.name ?? "");
  const [country, setCountry] = useState(rate?.country ?? "");
  const [region, setRegion] = useState(rate?.region ?? "");
  const [percent, setPercent] = useState(rate ? formatPercent(rate.rateBps).replace("%", "") : "");
  const [shipping, setShipping] = useState(rate?.appliesToShipping ?? true);
  const [active, setActive] = useState(rate?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const regions = REGIONS[country as CountryCode];

  return (
    <>
      <DialogHeader>
        <DialogTitle>{rate ? "Edit tax rate" : "Add a tax rate"}</DialogTitle>
        <DialogDescription>Charged on orders shipped to this place.</DialogDescription>
      </DialogHeader>
      <form
        id={id}
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const bps = parsePercent(percent);
          if (bps === null) {
            setErrors({ rateBps: "Enter a rate like 20 or 7.25 (up to two decimals)." });
            return;
          }
          startTransition(async () => {
            const r = await saveTaxRateAction({
              id: rate?.id ?? null,
              name,
              country,
              region: region || null,
              rateBps: bps,
              appliesToShipping: shipping,
              isActive: active,
            });
            if (r.ok) {
              toast.success("Tax rate saved.");
              onDone();
            } else setErrors(r.fieldErrors ?? { form: r.error });
          });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-country`}>Country</Label>
            <select
              id={`${id}-country`}
              className={SELECT}
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setRegion("");
              }}
              aria-invalid={!!errors.country}
              aria-describedby={errors.country ? `${id}-country-error` : undefined}
            >
              <option value="">Choose…</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            {errors.country && (
              <p id={`${id}-country-error`} className="text-sm text-destructive">
                {errors.country}
              </p>
            )}
          </div>
          {regions && (
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-region`}>State / province</Label>
              <select
                id={`${id}-region`}
                className={SELECT}
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                aria-invalid={!!errors.region}
                aria-describedby={errors.region ? `${id}-region-error` : undefined}
              >
                <option value="">Whole country</option>
                {regions.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
              {errors.region && (
                <p id={`${id}-region-error`} className="text-sm text-destructive">
                  {errors.region}
                </p>
              )}
            </div>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-name`}>Name on receipts</Label>
            <Input
              id={`${id}-name`}
              value={name}
              maxLength={80}
              placeholder="e.g. VAT, Sales tax"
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
            <Label htmlFor={`${id}-rate`}>Rate (%)</Label>
            <Input
              id={`${id}-rate`}
              inputMode="decimal"
              value={percent}
              placeholder="20"
              onChange={(e) => setPercent(e.target.value)}
              aria-invalid={!!errors.rateBps}
              aria-describedby={errors.rateBps ? `${id}-rateBps-error` : undefined}
            />
            {errors.rateBps && (
              <p id={`${id}-rateBps-error`} className="text-sm text-destructive">
                {errors.rateBps}
              </p>
            )}
          </div>
        </div>
        <Checkbox checked={shipping} onChange={setShipping}>
          Also charge it on shipping
        </Checkbox>
        <Checkbox checked={active} onChange={setActive}>
          Charge this rate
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

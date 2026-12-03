"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { MoveButtons } from "@/components/admin/move-buttons";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { EmptyState, Panel, ToneBadge } from "@/components/admin/page";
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
import { ROUNDING_RULES, formatMoney, type RoundingRule } from "@/lib/money/money";
import { ROUNDING_LABELS, examplePrice } from "@/lib/settings/currencies";
import {
  deleteCurrencyAction,
  moveCurrencyAction,
  saveCurrencyAction,
} from "@/server/actions/admin/settings";

export type CurrencyListItem = {
  code: string;
  name: string;
  exchangeRate: string;
  rounding: RoundingRule;
  isEnabled: boolean;
  fixedPrices: number;
};

type Base = { code: string; name: string; locale: string };

const SELECT = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
/** The price used in examples: 24.00 in the base currency. */
const SAMPLE = 2400;

export function CurrencySettings({
  base,
  currencies,
  options,
}: {
  base: Base;
  currencies: CurrencyListItem[];
  /** Currencies that can still be added. */
  options: { code: string; name: string }[];
}) {
  const [editing, setEditing] = useState<CurrencyListItem | "new" | null>(null);
  const sample = formatMoney(SAMPLE, base.code, base.locale);

  return (
    <div className="grid gap-6">
      <Panel title="Base currency">
        <p className="p-4 text-sm">
          <span className="font-medium">
            {base.name} ({base.code})
          </span>
          <span className="block text-muted-foreground">
            You enter prices, costs and shipping rates in {base.code}, and reports add up in it.
            It&apos;s set in <code>brand.config.ts</code> because changing it would change the
            meaning of every stored amount.
          </span>
        </p>
      </Panel>

      <Panel
        title="Currencies shoppers can choose"
        description={`Prices are converted from ${base.code} with your exchange rate, then rounded. Orders are charged in the shopper's currency.`}
        actions={
          <Button size="sm" onClick={() => setEditing("new")}>
            <PlusIcon /> Add currency
          </Button>
        }
      >
        {currencies.length === 0 ? (
          <EmptyState
            title={`Only ${base.code} for now`}
            description="Add a currency to let shoppers see prices and pay in it."
          />
        ) : (
          <ul className="divide-y">
            {currencies.map((c, i) => {
              const example = examplePrice(SAMPLE, base.code, c);
              return (
                <li
                  key={c.code}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {c.name} ({c.code}){" "}
                      {!c.isEnabled && <ToneBadge tone="muted">Hidden</ToneBadge>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      1 {base.code} = {Number(c.exchangeRate)} {c.code} ·{" "}
                      {ROUNDING_LABELS[c.rounding].label.toLowerCase()}
                      {c.fixedPrices > 0 &&
                        ` · ${c.fixedPrices} fixed price${c.fixedPrices === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  {example !== null && (
                    <span className="text-muted-foreground tabular-nums">
                      {sample} → {formatMoney(example, c.code, base.locale)}
                    </span>
                  )}
                  <div className="flex gap-1">
                    <MoveButtons
                      id={c.code}
                      title={c.code}
                      first={i === 0}
                      last={i === currencies.length - 1}
                      action={moveCurrencyAction}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Edit ${c.code}`}
                      onClick={() => setEditing(c)}
                    >
                      <PencilIcon />
                    </Button>
                    <ConfirmDialog
                      trigger={
                        <Button size="icon" variant="ghost" aria-label={`Remove ${c.code}`}>
                          <Trash2Icon />
                        </Button>
                      }
                      title={`Remove ${c.name}?`}
                      description={[
                        `Shoppers using ${c.code} switch back to ${base.code}. Past orders keep the currency they were paid in.`,
                        c.fixedPrices > 0 &&
                          `The ${c.fixedPrices} fixed price${c.fixedPrices === 1 ? "" : "s"} in ${c.code} will be deleted. To keep them, hide the currency instead.`,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      confirmLabel="Remove currency"
                      onConfirm={async () => {
                        const r = await deleteCurrencyAction(c.code);
                        if (r.ok) toast.success(`${c.code} removed.`);
                        else toast.error(r.error);
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          {editing && (
            <CurrencyForm
              key={editing === "new" ? "new" : editing.code}
              currency={editing === "new" ? null : editing}
              base={base}
              options={options}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CurrencyForm({
  currency,
  base,
  options,
  onDone,
}: {
  currency: CurrencyListItem | null;
  base: Base;
  options: { code: string; name: string }[];
  onDone: () => void;
}) {
  const id = useId();
  const [code, setCode] = useState(currency?.code ?? "");
  const [rate, setRate] = useState(currency ? String(Number(currency.exchangeRate)) : "");
  const [rounding, setRounding] = useState<RoundingRule>(currency?.rounding ?? "x.99");
  const [enabled, setEnabled] = useState(currency?.isEnabled ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const preview = code
    ? examplePrice(SAMPLE, base.code, { code, exchangeRate: rate, rounding })
    : null;
  const error = (field: string) =>
    errors[field] ? (
      <p id={`${id}-${field}-error`} className="text-sm text-destructive">
        {errors[field]}
      </p>
    ) : null;
  const describedBy = (field: string, help?: string) =>
    [errors[field] ? `${id}-${field}-error` : null, help].filter(Boolean).join(" ") || undefined;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{currency ? `Edit ${currency.name}` : "Add a currency"}</DialogTitle>
        <DialogDescription>
          Shoppers pick it in the store header. Prices are converted from {base.code}.
        </DialogDescription>
      </DialogHeader>
      <form
        id={id}
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const r = await saveCurrencyAction(
              { code, exchangeRate: rate.trim(), rounding, isEnabled: enabled },
              currency === null,
            );
            if (r.ok) {
              toast.success(`${code} saved.`);
              onDone();
            } else setErrors(r.fieldErrors ?? { form: r.error });
          });
        }}
      >
        {currency ? null : (
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-code`}>Currency</Label>
            <select
              id={`${id}-code`}
              className={SELECT}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-invalid={!!errors.code}
              aria-describedby={describedBy("code")}
            >
              <option value="">Choose…</option>
              {options.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.name} ({o.code})
                </option>
              ))}
            </select>
            {error("code")}
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-rate`}>
            Exchange rate: 1 {base.code} = ? {code || "…"}
          </Label>
          <Input
            id={`${id}-rate`}
            inputMode="decimal"
            value={rate}
            placeholder="0.92"
            onChange={(e) => setRate(e.target.value)}
            aria-invalid={!!errors.exchangeRate}
            aria-describedby={describedBy("exchangeRate", `${id}-rate-help`)}
          />
          <p id={`${id}-rate-help`} className="text-xs text-muted-foreground">
            Prices don&apos;t follow the markets on their own: update the rate when you want prices
            to change.
          </p>
          {error("exchangeRate")}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-rounding`}>Rounding</Label>
          <select
            id={`${id}-rounding`}
            className={SELECT}
            value={rounding}
            onChange={(e) => setRounding(e.target.value as RoundingRule)}
            aria-describedby={describedBy("rounding")}
          >
            {ROUNDING_RULES.map((r) => (
              <option key={r} value={r}>
                {ROUNDING_LABELS[r].label}
              </option>
            ))}
          </select>
          {error("rounding")}
        </div>
        <p className="rounded-md bg-muted px-3 py-2 text-sm" aria-live="polite">
          {preview === null
            ? "Choose a currency and enter a rate to see an example."
            : `A ${formatMoney(SAMPLE, base.code, base.locale)} product will cost ${formatMoney(preview, code, base.locale)}.`}
        </p>
        <Checkbox checked={enabled} onChange={setEnabled}>
          Show it to shoppers
        </Checkbox>
        {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
      </form>
      <DialogFooter>
        <Button variant="outline" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" form={id} disabled={pending}>
          {pending ? "Saving…" : "Save currency"}
        </Button>
      </DialogFooter>
    </>
  );
}

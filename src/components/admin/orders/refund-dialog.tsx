"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { MoneyInput } from "@/components/admin/products/editor/money-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/money/money";
import {
  remainingRefundCents,
  shippingRefundCents,
  suggestRefundCents,
  type RefundableOrder,
} from "@/lib/orders/refunds";
import { refundOrderAction } from "@/server/actions/admin/orders";

import { Checkbox } from "./order-actions";

export type RefundDialogItem = RefundableOrder["items"][number] & {
  title: string;
  variantTitle: string | null;
  /** False when the product was deleted, so it can't go back in stock. */
  restockable: boolean;
};

export function RefundDialog({
  orderId,
  order,
  items,
  currency,
  locale,
  online,
}: {
  orderId: string;
  order: Omit<RefundableOrder, "items">;
  items: RefundDialogItem[];
  currency: string;
  locale: string;
  /** Refunded through the payment provider (vs. recorded for an offline payment). */
  online: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [shipping, setShipping] = useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [edited, setEdited] = useState(false);
  const [restock, setRestock] = useState(true);
  const [notify, setNotify] = useState(true);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const full: RefundableOrder = { ...order, items };
  const money = (cents: number) => formatMoney(cents, currency, locale);
  const selection = Object.entries(quantities)
    .filter(([, q]) => q > 0)
    .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
  const suggested = suggestRefundCents(full, selection, shipping);
  const value = edited ? amount : suggested || null;
  const remaining = remainingRefundCents(full);
  const shippingCents = shippingRefundCents(full);
  const canRestock = selection.some((s) => items.find((i) => i.id === s.orderItemId)?.restockable);

  const reset = () => {
    setQuantities({});
    setShipping(false);
    setAmount(null);
    setEdited(false);
    setReason("");
    setError(null);
  };

  const selectAll = () => {
    setQuantities(Object.fromEntries(items.map((i) => [i.id, i.quantity - i.refundedQuantity])));
    setShipping(shippingCents > 0);
    setEdited(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Refund</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Refund</DialogTitle>
          <DialogDescription>
            {online
              ? "The money goes back to the customer's card or wallet."
              : "This payment was taken outside the store: return the money yourself, then record it here."}{" "}
            Up to {money(remaining)} can be refunded.
          </DialogDescription>
        </DialogHeader>
        <form
          id={id}
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!value) {
              setError("Enter an amount above zero.");
              return;
            }
            startTransition(async () => {
              const result = await refundOrderAction({
                orderId,
                items: selection,
                amountCents: value,
                restock: restock && canRestock,
                notify,
                reason,
              });
              if (result.ok) {
                toast.success(
                  `Refunded ${money(result.data.amountCents)}${result.data.restocked ? `; ${result.data.restocked} back in stock` : ""}.`,
                );
                setOpen(false);
                reset();
              } else {
                setError(result.error);
              }
            });
          }}
        >
          <fieldset className="grid gap-2">
            <div className="flex items-center justify-between">
              <legend className="text-sm font-medium">Items</legend>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={selectAll}
              >
                Select everything
              </Button>
            </div>
            <ul className="divide-y rounded-md border">
              {items.map((item) => {
                const left = item.quantity - item.refundedQuantity;
                return (
                  <li key={item.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.variantTitle ? `${item.variantTitle} · ` : ""}
                        {left === 0
                          ? "Fully refunded"
                          : `${left} of ${item.quantity} refundable · ${money(Math.round(item.totalCents / item.quantity))} each`}
                      </p>
                    </div>
                    <Input
                      type="number"
                      min={0}
                      max={left}
                      step={1}
                      disabled={left === 0}
                      value={quantities[item.id] ?? 0}
                      aria-label={`Quantity of ${item.title} to refund`}
                      onChange={(e) => {
                        const n = Math.max(
                          0,
                          Math.min(left, Math.floor(Number(e.target.value) || 0)),
                        );
                        setQuantities((q) => ({ ...q, [item.id]: n }));
                        setEdited(false);
                      }}
                      className="h-8 w-20"
                    />
                  </li>
                );
              })}
            </ul>
          </fieldset>
          {shippingCents > 0 && (
            <Checkbox
              checked={shipping}
              onChange={(c) => {
                setShipping(c);
                setEdited(false);
              }}
            >
              Refund shipping ({money(shippingCents)})
            </Checkbox>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-amount`}>Amount to refund</Label>
            <MoneyInput
              id={`${id}-amount`}
              currency={currency}
              nullable
              value={value}
              onChange={(cents) => {
                setAmount(cents);
                setEdited(true);
              }}
              className="w-40"
            />
            <p className="text-xs text-muted-foreground">
              {edited && suggested > 0 && value !== suggested
                ? `The selected items come to ${money(suggested)}. `
                : ""}
              You can refund any amount, e.g. a goodwill gesture with no items.
            </p>
          </div>
          {canRestock && (
            <Checkbox checked={restock} onChange={setRestock}>
              Put the selected items back in stock
            </Checkbox>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-reason`}>Reason (optional)</Label>
            <Input
              id={`${id}-reason`}
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Arrived damaged"
            />
          </div>
          <Checkbox checked={notify} onChange={setNotify}>
            Email the customer (the reason is included)
          </Checkbox>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={id} disabled={pending || !value}>
            {pending ? "Refunding…" : value ? `Refund ${money(value)}` : "Refund"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

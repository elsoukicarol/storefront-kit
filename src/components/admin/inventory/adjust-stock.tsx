"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ADJUSTMENT_REASON_LABEL,
  ADJUSTMENT_REASONS,
  planAdjustment,
  type Adjustment,
  type AdjustmentReason,
} from "@/lib/inventory/adjust";
import { adjustStockAction } from "@/server/actions/admin/inventory";

const MODE_REASON: Record<Adjustment["mode"], AdjustmentReason> = {
  add: "RESTOCK",
  remove: "DAMAGED",
  set: "CORRECTION",
};

/** Add, remove or count stock for one variant, with a reason for the history. */
export function AdjustStockForm({
  variantId,
  stock,
  onDone,
}: {
  variantId: string;
  stock: number;
  onDone?: () => void;
}) {
  const id = useId();
  const [mode, setMode] = useState<Adjustment["mode"]>("add");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState<AdjustmentReason>("RESTOCK");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const n = Number(quantity);
  const plan = quantity.trim() === "" ? null : planAdjustment(stock, { mode, quantity: n, reason });

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!plan?.ok) return;
        startTransition(async () => {
          const result = await adjustStockAction({
            variantId,
            mode,
            quantity: n,
            reason,
            note: note || undefined,
          });
          if (result.ok) {
            toast.success(`Stock is now ${result.data.stock}.`);
            setQuantity("");
            setNote("");
            onDone?.();
          } else toast.error(result.error);
        });
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Change</legend>
        <div className="flex flex-wrap gap-4">
          {(
            [
              ["add", "Add"],
              ["remove", "Remove"],
              ["set", "Set to (count)"],
            ] as const
          ).map(([m, label]) => (
            <label key={m} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${id}-mode`}
                className="accent-primary"
                checked={mode === m}
                onChange={() => {
                  setMode(m);
                  setReason(MODE_REASON[m]);
                }}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-qty`}>Quantity</Label>
          <Input
            id={`${id}-qty`}
            type="number"
            min={0}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-reason`}>Reason</Label>
          <select
            id={`${id}-reason`}
            value={reason}
            onChange={(e) => setReason(e.target.value as AdjustmentReason)}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            {ADJUSTMENT_REASONS.map((r) => (
              <option key={r} value={r}>
                {ADJUSTMENT_REASON_LABEL[r]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-note`}>Note (optional)</Label>
        <Input
          id={`${id}-note`}
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Supplier delivery 1042"
        />
      </div>
      <p className="text-sm" aria-live="polite">
        {plan === null ? (
          <span className="text-muted-foreground">Current stock: {stock}</span>
        ) : plan.ok ? (
          <>
            {stock} → <strong>{plan.stockAfter}</strong> ({plan.delta > 0 ? "+" : ""}
            {plan.delta})
          </>
        ) : (
          <span className="text-destructive">{plan.error}</span>
        )}
      </p>
      <Button type="submit" disabled={pending || !plan?.ok} className="justify-self-start">
        {pending ? "Saving…" : "Save adjustment"}
      </Button>
    </form>
  );
}

export function AdjustStockDialog({
  variantId,
  stock,
  title,
}: {
  variantId: string;
  stock: number;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label={`Adjust stock of ${title}`}>
          Adjust
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <AdjustStockForm variantId={variantId} stock={stock} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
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
import { Textarea } from "@/components/ui/textarea";
import { CARRIERS, type CarrierId } from "@/lib/orders/tracking";
import type { OrderActions } from "@/lib/orders/workflow";
import {
  addOrderNoteAction,
  addShipmentAction,
  cancelOrderAction,
  changeOrderStatusAction,
  markOrderPaidAction,
} from "@/server/actions/admin/orders";
/** Any admin action result; only success and the message matter here. */
export type AnyResult = { ok: true } | { ok: false; error: string };

function report(result: AnyResult, success: string) {
  if (result.ok) toast.success(success);
  else toast.error(result.error);
  return result.ok;
}

export function Checkbox({
  checked,
  onChange,
  children,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

/** The workflow buttons in the order header: only the steps the order can take now. */
export function OrderStatusActions({
  orderId,
  actions,
  can,
  paymentMethodLabel,
  refundable,
}: {
  orderId: string;
  actions: OrderActions;
  can: { fulfill: boolean; cancel: boolean; refund: boolean };
  paymentMethodLabel: string;
  /** Formatted amount that would be refunded on cancel, or null. */
  refundable: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<AnyResult>, success: string) =>
    startTransition(async () => {
      report(await fn(), success);
    });

  return (
    <>
      {can.fulfill && actions.markPaid && (
        <ConfirmDialog
          trigger={<Button variant="outline">Mark as paid</Button>}
          title="Mark this order as paid?"
          description={`Only do this once the money has arrived (${paymentMethodLabel.toLowerCase()}).`}
          confirmLabel="Mark as paid"
          destructive={false}
          onConfirm={async () => {
            report(await markOrderPaidAction(orderId), "Order marked as paid.");
          }}
        />
      )}
      {can.fulfill && actions.startProcessing && (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            run(() => changeOrderStatusAction(orderId, "PROCESSING"), "Order is now processing.")
          }
        >
          Start processing
        </Button>
      )}
      {can.fulfill && actions.markDelivered && (
        <ConfirmDialog
          trigger={<Button variant="outline">Mark as delivered</Button>}
          title="Mark this order as delivered?"
          description="Do this when the carrier confirms delivery or the customer has collected it."
          confirmLabel="Mark as delivered"
          destructive={false}
          onConfirm={async () => {
            report(
              await changeOrderStatusAction(orderId, "DELIVERED"),
              "Order marked as delivered.",
            );
          }}
        />
      )}
      {can.cancel && actions.cancel && (
        <CancelOrderDialog orderId={orderId} refundable={refundable} canRefund={can.refund} />
      )}
    </>
  );
}

function CancelOrderDialog({
  orderId,
  refundable,
  canRefund,
}: {
  orderId: string;
  refundable: string | null;
  canRefund: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [restock, setRestock] = useState(true);
  const [refund, setRefund] = useState(true);
  const [notify, setNotify] = useState(true);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const willRefund = !!refundable && canRefund && refund;

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant="outline" className="text-destructive">
          Cancel order
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this order?</DialogTitle>
          <DialogDescription>This can&apos;t be undone.</DialogDescription>
        </DialogHeader>
        <form
          id={id}
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const result = await cancelOrderAction({
                orderId,
                restock,
                refund: willRefund,
                notify,
                reason,
              });
              if (
                report(result, willRefund ? "Order cancelled and refunded." : "Order cancelled.")
              ) {
                setOpen(false);
              }
            });
          }}
        >
          <Checkbox checked={restock} onChange={setRestock}>
            Put the items back in stock
          </Checkbox>
          {refundable &&
            (canRefund ? (
              <>
                <Checkbox checked={refund} onChange={setRefund}>
                  Refund the payment ({refundable})
                </Checkbox>
                {refund && (
                  <Checkbox checked={notify} onChange={setNotify}>
                    Email the customer about the refund
                  </Checkbox>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                The customer paid {refundable}. Ask an admin to refund it.
              </p>
            ))}
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-reason`}>Reason (optional, for the timeline)</Label>
            <Input
              id={`${id}-reason`}
              value={reason}
              maxLength={200}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Customer changed their mind"
            />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Keep order
          </Button>
          <Button type="submit" form={id} variant="destructive" disabled={pending}>
            {pending ? "Cancelling…" : "Cancel order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Add a parcel with tracking; the customer gets the shipping email. */
export function ShipOrderDialog({ orderId, again }: { orderId: string; again: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [carrier, setCarrier] = useState<CarrierId>("ups");
  const [carrierName, setCarrierName] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant={again ? "outline" : "default"}>
          {again ? "Add another shipment" : "Add tracking & ship"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{again ? "Add another shipment" : "Ship this order"}</DialogTitle>
          <DialogDescription>
            The order is marked as shipped and the customer can follow the parcel.
          </DialogDescription>
        </DialogHeader>
        <form
          id={id}
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const result = await addShipmentAction({
                orderId,
                carrier,
                carrierName,
                trackingNumber,
                trackingUrl,
                notify,
              });
              if (result.ok) {
                toast.success(notify ? "Shipped. The customer has been emailed." : "Shipped.");
                setOpen(false);
                setTrackingNumber("");
                setTrackingUrl("");
                setErrors({});
              } else {
                setErrors(result.fieldErrors ?? {});
                if (!result.fieldErrors) toast.error(result.error);
              }
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-carrier`}>Carrier</Label>
              <select
                id={`${id}-carrier`}
                value={carrier}
                onChange={(e) => setCarrier(e.target.value as CarrierId)}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                {CARRIERS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {carrier === "other" && (
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-name`}>Carrier name</Label>
                <Input
                  id={`${id}-name`}
                  value={carrierName}
                  maxLength={60}
                  onChange={(e) => setCarrierName(e.target.value)}
                  aria-invalid={!!errors.carrierName}
                  aria-describedby={errors.carrierName ? `${id}-carrierName-error` : undefined}
                />
                {errors.carrierName && (
                  <p id={`${id}-carrierName-error`} className="text-sm text-destructive">
                    {errors.carrierName}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-number`}>Tracking number</Label>
            <Input
              id={`${id}-number`}
              value={trackingNumber}
              maxLength={100}
              autoComplete="off"
              onChange={(e) => setTrackingNumber(e.target.value)}
              aria-invalid={!!errors.trackingNumber}
              aria-describedby={errors.trackingNumber ? `${id}-trackingNumber-error` : undefined}
            />
            {errors.trackingNumber && (
              <p id={`${id}-trackingNumber-error`} className="text-sm text-destructive">
                {errors.trackingNumber}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-url`}>
              Tracking link {carrier === "other" ? "(optional)" : "(optional, we build it for you)"}
            </Label>
            <Input
              id={`${id}-url`}
              type="url"
              value={trackingUrl}
              onChange={(e) => setTrackingUrl(e.target.value)}
              placeholder="https://"
              aria-invalid={!!errors.trackingUrl}
              aria-describedby={errors.trackingUrl ? `${id}-trackingUrl-error` : undefined}
            />
            {errors.trackingUrl && (
              <p id={`${id}-trackingUrl-error`} className="text-sm text-destructive">
                {errors.trackingUrl}
              </p>
            )}
          </div>
          <Checkbox checked={notify} onChange={setNotify}>
            Email the customer the tracking details
          </Checkbox>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={id} disabled={pending}>
            {pending ? "Saving…" : "Mark as shipped"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Internal note form, shared by orders and customers. */
export function NoteForm({
  submit,
  label = "Add a note",
  placeholder = "Only staff can see notes.",
}: {
  submit: (body: string) => Promise<AnyResult>;
  label?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [body, setBody] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          if (report(await submit(body), "Note added.")) setBody("");
        });
      }}
    >
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <Textarea
        id={id}
        value={body}
        maxLength={2_000}
        rows={2}
        placeholder={placeholder}
        onChange={(e) => setBody(e.target.value)}
      />
      <Button
        type="submit"
        size="sm"
        variant="outline"
        className="justify-self-end"
        disabled={pending || !body.trim()}
      >
        {pending ? "Saving…" : label}
      </Button>
    </form>
  );
}

export function OrderNoteForm({ orderId }: { orderId: string }) {
  return <NoteForm submit={(body) => addOrderNoteAction(orderId, body)} />;
}

"use client";

import { MailIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Checkbox } from "@/components/admin/orders/order-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  saveReminderSettingsAction,
  sendCartReminderAction,
} from "@/server/actions/admin/marketing";

export function ReminderSettingsForm({
  enabled: initialEnabled,
  delayHours: initialDelay,
}: {
  enabled: boolean;
  delayHours: number;
}) {
  const id = useId();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [delay, setDelay] = useState(String(initialDelay));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="grid gap-3 p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = await saveReminderSettingsAction({
            enabled,
            delayHours: delay.trim() === "" ? Number.NaN : Number(delay),
          });
          if (r.ok) {
            setError(null);
            toast.success(enabled ? "Reminders turned on." : "Reminders turned off.");
          } else setError(r.fieldErrors?.delayHours ?? r.error);
        });
      }}
    >
      <Checkbox checked={enabled} onChange={setEnabled}>
        Email shoppers who leave checkout without ordering (one reminder each)
      </Checkbox>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-delay`}>Send after (hours)</Label>
          <Input
            id={`${id}-delay`}
            className="w-28"
            inputMode="numeric"
            value={delay}
            onChange={(e) => setDelay(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-delay-error` : undefined}
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      {error && (
        <p id={`${id}-delay-error`} className="text-destructive">
          {error}
        </p>
      )}
      <p className="text-muted-foreground">
        Reminders are sent by the scheduled job at <code>/api/cron/abandoned-checkouts</code>. Some
        countries require marketing consent for these emails; check the rules where your customers
        live.
      </p>
    </form>
  );
}

export function SendReminderButton({ cartId, email }: { cartId: string; email: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      aria-label={pending ? undefined : `Send reminder to ${email}`}
      onClick={() =>
        startTransition(async () => {
          const r = await sendCartReminderAction(cartId);
          if (!r.ok) toast.error(r.error);
          else if (r.data.result === "sent") toast.success(`Reminder sent to ${email}.`);
          else if (r.data.result === "failed")
            toast.error("The email couldn't be sent. Try again later.");
          else toast.info("Nothing to send: the cart was ordered, emptied or already reminded.");
        })
      }
    >
      <MailIcon /> {pending ? "Sending…" : "Send reminder"}
    </Button>
  );
}

"use client";

import { CheckCircle2Icon, CircleAlertIcon, LoaderIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Panel, ToneBadge } from "@/components/admin/page";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { MoneyInput } from "@/components/admin/products/editor/money-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { checkStripeAction, savePaymentSettingAction } from "@/server/actions/admin/settings";
import type { StripeStatus } from "@/server/admin/settings/commerce";

export type PaymentMethodRow = {
  method: "STRIPE" | "CASH_ON_DELIVERY" | "BANK_TRANSFER";
  isEnabled: boolean;
  displayName: string;
  instructions: string | null;
  minOrderCents: number | null;
  maxOrderCents: number | null;
  countries: string[];
};

const DESCRIPTIONS: Record<PaymentMethodRow["method"], string> = {
  STRIPE: "Cards, wallets and the other methods switched on in your Stripe dashboard.",
  CASH_ON_DELIVERY:
    "Customers pay when the order arrives. You mark it paid once you have the money.",
  BANK_TRANSFER:
    "Customers transfer the money using your bank details. You mark it paid when it arrives.",
};

function StripeStatusCard() {
  const [status, setStatus] = useState<StripeStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const check = () =>
    startTransition(async () => {
      const r = await checkStripeAction();
      if (r.ok) {
        setStatus(r.data);
        setError(null);
      } else setError(r.error);
    });
  // Check once when the page opens.
  useEffect(check, []);

  let body: React.ReactNode;
  if (!status) {
    body = error ? (
      <p className="text-destructive">{error}</p>
    ) : (
      <p className="flex items-center gap-2 text-muted-foreground">
        <LoaderIcon className="size-4 animate-spin" aria-hidden /> Checking…
      </p>
    );
  } else if (status.provider === "test") {
    body = (
      <div className="grid gap-1">
        <p className="flex items-center gap-2 font-medium">
          <CircleAlertIcon className="size-4 text-destructive" aria-hidden /> Test payments (no
          Stripe account connected)
        </p>
        <p className="text-muted-foreground">
          Checkout shows a test page instead of taking real payments. Set{" "}
          <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code> in your hosting
          environment to accept real payments.
        </p>
      </div>
    );
  } else {
    const c = status.connection;
    body = (
      <div className="grid gap-2">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {c.ok ? (
            <CheckCircle2Icon className="size-4 text-primary-text" aria-hidden />
          ) : (
            <CircleAlertIcon className="size-4 text-destructive" aria-hidden />
          )}
          {c.ok ? `Connected to Stripe${c.accountName ? `: ${c.accountName}` : ""}` : c.error}
          <ToneBadge tone={status.mode === "live" ? "success" : "warning"}>
            {status.mode === "live" ? "Live mode" : "Test mode"}
          </ToneBadge>
        </p>
        <ul className="grid gap-1 text-muted-foreground">
          {c.ok && (
            <li>
              {c.chargesEnabled
                ? "Stripe can accept payments for this account."
                : "Stripe can't accept payments yet: finish your account setup in the Stripe dashboard."}
            </li>
          )}
          <li>
            {status.webhookSecret
              ? "Webhook secret is set, so payments and refunds are confirmed automatically."
              : "STRIPE_WEBHOOK_SECRET is missing: orders won't be marked paid. Add the webhook endpoint /api/webhooks/stripe in Stripe and set the secret."}
          </li>
        </ul>
      </div>
    );
  }

  return (
    <Panel
      title="Online payments"
      actions={
        <Button size="sm" variant="outline" onClick={check} disabled={pending}>
          <RefreshCwIcon className={pending ? "animate-spin" : undefined} /> Check again
        </Button>
      }
    >
      <div className="px-4 py-3 text-sm" aria-live="polite">
        {body}
      </div>
    </Panel>
  );
}

function MethodForm({ method, currency }: { method: PaymentMethodRow; currency: string }) {
  const id = useId();
  const [form, setForm] = useState({
    ...method,
    instructions: method.instructions ?? "",
    countries: method.countries.join(", "),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const offline = method.method !== "STRIPE";

  return (
    <Panel
      title={method.displayName}
      description={DESCRIPTIONS[method.method]}
      actions={
        <ToneBadge tone={method.isEnabled ? "success" : "muted"}>
          {method.isEnabled ? "On" : "Off"}
        </ToneBadge>
      }
    >
      <form
        className="grid gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const r = await savePaymentSettingAction({
              ...form,
              instructions: form.instructions,
              countries: form.countries
                .split(/[\s,]+/)
                .map((c) => c.trim().toUpperCase())
                .filter(Boolean),
            });
            if (r.ok) {
              toast.success(`${form.displayName} saved.`);
              setErrors({});
            } else setErrors(r.fieldErrors ?? { form: r.error });
          });
        }}
      >
        <Checkbox checked={form.isEnabled} onChange={(isEnabled) => set({ isEnabled })}>
          Offer {method.method === "STRIPE" ? "online payment" : form.displayName.toLowerCase()} at
          checkout
        </Checkbox>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-name`}>Name at checkout</Label>
            <Input
              id={`${id}-name`}
              value={form.displayName}
              maxLength={80}
              onChange={(e) => set({ displayName: e.target.value })}
              aria-invalid={!!errors.displayName}
              aria-describedby={errors.displayName ? `${id}-displayName-error` : undefined}
            />
            {errors.displayName && (
              <p id={`${id}-displayName-error`} className="text-sm text-destructive">
                {errors.displayName}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-countries`}>Only for these countries (optional)</Label>
            <Input
              id={`${id}-countries`}
              value={form.countries}
              placeholder="Everywhere"
              onChange={(e) => set({ countries: e.target.value })}
              aria-invalid={
                !!errors.countries || Object.keys(errors).some((k) => k.startsWith("countries."))
              }
              aria-describedby={
                errors.countries || Object.keys(errors).some((k) => k.startsWith("countries."))
                  ? `${id}-countries-error`
                  : undefined
              }
            />
            {(errors.countries ||
              Object.entries(errors).find(([k]) => k.startsWith("countries."))) && (
              <p id={`${id}-countries-error`} className="text-sm text-destructive">
                Use two-letter country codes, like US, DE.
              </p>
            )}
          </div>
        </div>
        {offline && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-min`}>Minimum order (optional)</Label>
                <MoneyInput
                  id={`${id}-min`}
                  currency={currency}
                  nullable
                  value={form.minOrderCents}
                  onChange={(minOrderCents) => set({ minOrderCents })}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-max`}>Maximum order (optional)</Label>
                <MoneyInput
                  id={`${id}-max`}
                  currency={currency}
                  nullable
                  value={form.maxOrderCents}
                  onChange={(maxOrderCents) => set({ maxOrderCents })}
                  aria-invalid={!!errors.maxOrderCents}
                  aria-describedby={errors.maxOrderCents ? `${id}-maxOrderCents-error` : undefined}
                />
                {errors.maxOrderCents && (
                  <p id={`${id}-maxOrderCents-error`} className="text-sm text-destructive">
                    {errors.maxOrderCents}
                  </p>
                )}
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-instructions`}>
                {method.method === "BANK_TRANSFER"
                  ? "Bank details and instructions"
                  : "Instructions (optional)"}
              </Label>
              <Textarea
                id={`${id}-instructions`}
                value={form.instructions}
                rows={4}
                maxLength={2_000}
                placeholder={
                  method.method === "BANK_TRANSFER"
                    ? "Account name, IBAN / account number, bank. Shown at checkout and in the confirmation email."
                    : "e.g. Please have the exact amount ready."
                }
                onChange={(e) => set({ instructions: e.target.value })}
                aria-invalid={!!errors.instructions}
                aria-describedby={errors.instructions ? `${id}-instructions-error` : undefined}
              />
              {errors.instructions && (
                <p id={`${id}-instructions-error`} className="text-sm text-destructive">
                  {errors.instructions}
                </p>
              )}
            </div>
          </>
        )}
        {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
        <Button type="submit" disabled={pending} className="justify-self-start">
          {pending ? "Saving…" : "Save"}
        </Button>
      </form>
    </Panel>
  );
}

export function PaymentSettings({
  methods,
  currency,
}: {
  methods: PaymentMethodRow[];
  currency: string;
}) {
  return (
    <div className="grid gap-6">
      <StripeStatusCard />
      {methods.map((m) => (
        <MethodForm key={m.method} method={m} currency={currency} />
      ))}
    </div>
  );
}

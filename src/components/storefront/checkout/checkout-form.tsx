"use client";

import { LockIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { cn } from "cn";

import { CheckboxField, FormMessage, TextField } from "@/components/forms/form-fields";
import {
  guestCheckoutId,
  readGuestCartLines,
  useCart,
} from "@/components/storefront/cart/cart-provider";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { FieldErrors } from "@/lib/account/schemas";
import type { CheckoutPaymentMethod } from "@/lib/checkout/schemas";
import { formatMoney } from "@/lib/money/money";
import {
  placeOrderAction,
  quoteCheckoutAction,
  returnFromPaymentAction,
} from "@/server/actions/checkout";
import type { CheckoutQuote } from "@/server/checkout/quote";

import { AddressFields, emptyAddress, type AddressValues } from "./address-fields";
import { CheckoutSummary } from "./checkout-summary";

export type SavedAddress = {
  id: string;
  firstName: string;
  lastName: string;
  company: string | null;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  postalCode: string;
  country: string;
  phone: string | null;
  isDefaultShipping: boolean;
};

const NEW_ADDRESS = "new";

function toValues(a: SavedAddress): AddressValues {
  return {
    firstName: a.firstName,
    lastName: a.lastName,
    company: a.company ?? "",
    line1: a.line1,
    line2: a.line2 ?? "",
    city: a.city,
    region: a.region ?? "",
    postalCode: a.postalCode,
    country: a.country,
    phone: a.phone ?? "",
  };
}

function oneLine(a: SavedAddress): string {
  return [a.line1, a.line2, a.city, a.postalCode, a.country].filter(Boolean).join(", ");
}

export function CheckoutForm({
  user,
  addresses,
  countries,
  defaultCountry,
  codesEnabled,
  cancelledOrderToken,
}: {
  user: { email: string; name: string | null } | null;
  addresses: SavedAddress[];
  countries: { code: string; name: string }[];
  defaultCountry: string;
  codesEnabled: boolean;
  cancelledOrderToken: string | null;
}) {
  const router = useRouter();
  const { view: cartView, loading: cartLoading, refresh: refreshCart } = useCart();
  const defaultAddress = addresses.find((a) => a.isDefaultShipping) ?? addresses[0];

  const [email, setEmail] = useState(user?.email ?? "");
  const [quoteEmail, setQuoteEmail] = useState(user?.email ?? "");
  const signedIn = user !== null;
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [addressChoice, setAddressChoice] = useState(defaultAddress?.id ?? NEW_ADDRESS);
  const [shipping, setShipping] = useState<AddressValues>(
    defaultAddress ? toValues(defaultAddress) : emptyAddress(defaultCountry),
  );
  const [saveAddress, setSaveAddress] = useState(true);
  const [billingSame, setBillingSame] = useState(true);
  const [billing, setBilling] = useState<AddressValues>(emptyAddress(defaultCountry));
  const [shippingRateId, setShippingRateId] = useState<string | null>(null);
  const [chosenMethod, setChosenMethod] = useState<CheckoutPaymentMethod | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const [checkout, setCheckout] = useState<CheckoutQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const quoteSeq = useRef(0);

  // Came back from the payment page without paying: release that order (once).
  const handledReturn = useRef<string | null>(null);
  useEffect(() => {
    if (!cancelledOrderToken || handledReturn.current === cancelledOrderToken) return;
    handledReturn.current = cancelledOrderToken;
    void returnFromPaymentAction(cancelledOrderToken).then(() => {
      toast.info("Payment cancelled. Your order wasn't placed, and your cart is still here.");
      refreshCart();
      router.replace("/checkout", { scroll: false });
    });
  }, [cancelledOrderToken, refreshCart, router]);

  // ── Live quote ───────────────────────────────────────────────────────────
  const cartKey = cartView
    ? `${cartView.currency.code}|${cartView.lines.map((l) => `${l.variantId}:${l.quantity}`).join(",")}`
    : null;
  const destination = useMemo(
    () =>
      shipping.country ? { country: shipping.country, region: shipping.region || null } : null,
    [shipping.country, shipping.region],
  );

  // What the summary was last priced for. Until it matches what's on screen (the
  // quote is debounced), the order can't be placed with a stale total.
  const quoteKey = JSON.stringify([cartKey, destination, shippingRateId, appliedCode, quoteEmail]);
  const [quotedKey, setQuotedKey] = useState<string | null>(null);

  useEffect(() => {
    if (cartLoading || cartKey === null) return;
    const seq = ++quoteSeq.current;
    const key = quoteKey;
    const timer = window.setTimeout(async () => {
      setQuoting(true);
      try {
        const result = await quoteCheckoutAction({
          guestLines: readGuestCartLines(),
          checkoutId: signedIn ? undefined : (guestCheckoutId() ?? undefined),
          email: quoteEmail,
          destination,
          shippingRateId,
          discountCode: appliedCode,
        });
        if (seq !== quoteSeq.current || !result) return;
        setCheckout(result);
        const { quote } = result;
        if (quote.shipping.status === "ok" && quote.shipping.selected.id !== shippingRateId) {
          setShippingRateId(quote.shipping.selected.id);
        }
        if (appliedCode && !quote.code.applied) {
          setCodeError(quote.code.message ?? "That code can't be used.");
          setCodeInput(appliedCode);
          setAppliedCode(null);
        }
      } catch {
        if (seq === quoteSeq.current) toast.error("We couldn't update your order summary.");
      } finally {
        if (seq === quoteSeq.current) {
          setQuoting(false);
          setQuotedKey(key);
        }
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    cartLoading,
    cartKey,
    destination,
    shippingRateId,
    appliedCode,
    quoteEmail,
    signedIn,
    quoteKey,
  ]);

  // The shopper's payment choice, or the first usable method if theirs no longer applies.
  const methods = checkout?.paymentMethods ?? [];
  const usableMethods = methods.filter((m) => !m.unavailable);
  const paymentMethod = usableMethods.some((m) => m.method === chosenMethod)
    ? chosenMethod
    : (usableMethods[0]?.method ?? null);

  // ── Actions ──────────────────────────────────────────────────────────────
  function chooseAddress(id: string) {
    setAddressChoice(id);
    const saved = addresses.find((a) => a.id === id);
    setShipping(saved ? toValues(saved) : emptyAddress(shipping.country || defaultCountry));
  }

  function applyCode() {
    const code = codeInput.trim();
    if (!code) return;
    setCodeError(null);
    setAppliedCode(code.toUpperCase());
  }

  async function placeOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!checkout || !paymentMethod || !shippingRateId) return;
    setPlacing(true);
    setErrors({});
    setFormMessage(null);
    try {
      const result = await placeOrderAction({
        guestLines: readGuestCartLines(),
        email,
        shippingAddress: shipping,
        billingSameAsShipping: billingSame,
        billingAddress: billingSame ? null : billing,
        shippingRateId,
        paymentMethod,
        discountCode: appliedCode,
        customerNote: note,
        saveAddress: !!user && addressChoice === NEW_ADDRESS && saveAddress,
        marketingConsent,
        expectedTotalCents: checkout.quote.totalCents,
      });
      if (result.ok) {
        // Leaving for the payment page (or the confirmation); keep the button busy.
        window.location.assign(result.redirectUrl);
        return;
      }
      setErrors(result.errors ?? {});
      setFormMessage(result.message);
      if (result.checkout) {
        setCheckout(result.checkout);
        refreshCart();
      }
      if (result.errors?.["shippingAddress.country"] || result.errors?.email) {
        setAddressChoice(NEW_ADDRESS);
      }
      setPlacing(false);
      requestAnimationFrame(() =>
        messageRef.current?.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          block: "center",
        }),
      );
    } catch {
      setFormMessage("Something went wrong. Nothing was charged. Please try again.");
      setPlacing(false);
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────
  if (!cartLoading && cartView && cartView.lines.length === 0) {
    return (
      <div className="rounded-lg border p-10 text-center">
        <p className="mb-4 text-muted-foreground">Your cart is empty.</p>
        <Button asChild>
          <Link href="/collections/all">Start shopping</Link>
        </Button>
      </div>
    );
  }
  if (countries.length === 0) {
    return (
      <FormMessage message="This store hasn't set up shipping yet, so orders can't be placed. Please check back soon." />
    );
  }

  const quote = checkout?.quote;
  const shippingOptions = quote?.shipping.status === "ok" ? quote.shipping.options : [];
  const money = (cents: number) =>
    checkout ? formatMoney(cents, checkout.cart.currency.code, checkout.cart.currency.locale) : "";
  const ready =
    !!checkout &&
    checkout.cartIsReady &&
    quote?.shipping.status === "ok" &&
    !!paymentMethod &&
    !quoting &&
    quotedKey === quoteKey &&
    !placing;
  const online = paymentMethod === "STRIPE" && (quote?.totalCents ?? 0) > 0;

  return (
    <form onSubmit={placeOrder} noValidate className="grid gap-10 lg:grid-cols-[1fr_24rem]">
      <div className="space-y-10">
        <div ref={messageRef} className="space-y-3 empty:hidden">
          {formMessage && <FormMessage message={formMessage} />}
          {checkout && checkout.cart.notices.length > 0 && (
            <div className="rounded-lg border border-destructive/30 p-4 text-sm" role="status">
              <ul className="mb-2 space-y-1">
                {checkout.cart.notices.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              {!checkout.cartIsReady && (
                <Link href="/cart" className="font-medium underline underline-offset-4">
                  Review your cart
                </Link>
              )}
            </div>
          )}
        </div>

        <fieldset className="space-y-4">
          <legend className="mb-4 text-xl font-semibold">Contact</legend>
          {user ? (
            <p className="text-sm text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{user.email}</span>
            </p>
          ) : (
            <>
              <TextField
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setQuoteEmail(email.trim())}
                error={errors.email}
                hint="We'll send your order confirmation here."
              />
              <p className="text-sm text-muted-foreground">
                Have an account?{" "}
                <Link
                  href="/sign-in?callbackUrl=/checkout"
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  Sign in
                </Link>{" "}
                for faster checkout.
              </p>
            </>
          )}
          <CheckboxField
            name="marketingConsent"
            label="Email me about new products and offers"
            checked={marketingConsent}
            onChange={(e) => setMarketingConsent(e.target.checked)}
          />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-4 text-xl font-semibold">Shipping address</legend>
          {addresses.length > 0 && (
            <div className="grid gap-2" role="radiogroup" aria-label="Saved addresses">
              {addresses.map((a) => (
                <ChoiceCard
                  key={a.id}
                  name="savedAddress"
                  checked={addressChoice === a.id}
                  onChange={() => chooseAddress(a.id)}
                  title={`${a.firstName} ${a.lastName}`}
                  detail={oneLine(a)}
                />
              ))}
              <ChoiceCard
                name="savedAddress"
                checked={addressChoice === NEW_ADDRESS}
                onChange={() => chooseAddress(NEW_ADDRESS)}
                title="Use a new address"
              />
            </div>
          )}
          {addressChoice === NEW_ADDRESS && (
            <>
              <AddressFields
                value={shipping}
                onChange={setShipping}
                countries={countries}
                errors={errors}
                prefix="shippingAddress"
              />
              {user && (
                <CheckboxField
                  name="saveAddress"
                  label="Save this address to my account"
                  checked={saveAddress}
                  onChange={(e) => setSaveAddress(e.target.checked)}
                />
              )}
            </>
          )}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-4 text-xl font-semibold">Shipping method</legend>
          {!quote ? (
            <Skeleton className="h-16 w-full" />
          ) : quote.shipping.status === "unavailable" ? (
            <p className="rounded-lg border p-4 text-sm text-destructive">
              Sorry, we don&apos;t ship to this address yet.
            </p>
          ) : quote.shipping.status === "needsAddress" ? (
            <p className="text-sm text-muted-foreground">Enter your address to see options.</p>
          ) : (
            <div className="grid gap-2">
              {shippingOptions.map((option) => (
                <ChoiceCard
                  key={option.id}
                  name="shippingRate"
                  checked={shippingRateId === option.id}
                  onChange={() => setShippingRateId(option.id)}
                  title={option.name}
                  detail={option.freeByThreshold ? "Free on orders like yours" : undefined}
                  aside={option.priceCents === 0 ? "Free" : money(option.priceCents)}
                />
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-4 text-xl font-semibold">Payment</legend>
          {!checkout ? (
            <Skeleton className="h-16 w-full" />
          ) : methods.length === 0 ? (
            <p className="text-sm text-destructive">
              No payment methods are available right now. Please contact us to order.
            </p>
          ) : (
            <div className="grid gap-2">
              {methods.map((m) => (
                <ChoiceCard
                  key={m.method}
                  name="paymentMethod"
                  checked={paymentMethod === m.method}
                  disabled={!!m.unavailable}
                  onChange={() => setChosenMethod(m.method)}
                  title={m.displayName}
                  detail={
                    m.unavailable ??
                    (m.method === "STRIPE"
                      ? "You'll pay securely on the next page."
                      : (m.instructions ?? undefined))
                  }
                />
              ))}
            </div>
          )}
          {errors.paymentMethod && (
            <p className="text-sm text-destructive">{errors.paymentMethod}</p>
          )}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-4 text-xl font-semibold">Billing address</legend>
          <CheckboxField
            name="billingSameAsShipping"
            label="Same as shipping address"
            checked={billingSame}
            onChange={(e) => setBillingSame(e.target.checked)}
          />
          {!billingSame && (
            <AddressFields
              value={billing}
              onChange={setBilling}
              countries={countries}
              errors={errors}
              prefix="billingAddress"
            />
          )}
          {errors.billingAddress && (
            <p className="text-sm text-destructive">{errors.billingAddress}</p>
          )}
        </fieldset>

        <fieldset>
          <legend className="sr-only">Order note</legend>
          <OrderNote value={note} onChange={setNote} error={errors.customerNote} />
        </fieldset>
      </div>

      <div className="space-y-4">
        {checkout ? (
          <CheckoutSummary
            checkout={checkout}
            updating={quoting}
            codesEnabled={codesEnabled}
            codeInput={codeInput}
            onCodeInput={(v) => {
              setCodeInput(v);
              setCodeError(null);
            }}
            appliedCode={appliedCode}
            codeError={codeError}
            onApplyCode={applyCode}
            onRemoveCode={() => {
              setAppliedCode(null);
              setCodeInput("");
            }}
          />
        ) : (
          <Skeleton className="h-96 w-full" />
        )}
        {/* After the summary on every screen size, so the total is seen before paying. */}
        <div className="space-y-3">
          <PlaceOrderButton ready={ready} placing={placing} online={online} />
        </div>
      </div>
    </form>
  );
}

function PlaceOrderButton({
  ready,
  placing,
  online,
}: {
  ready: boolean;
  placing: boolean;
  online: boolean;
}) {
  return (
    <>
      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={!ready}>
        <LockIcon aria-hidden />
        {placing ? "Placing order…" : online ? "Continue to payment" : "Place order"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {online
          ? "You'll be taken to our payment provider to pay securely."
          : "By placing your order you agree to pay using the method above."}
      </p>
    </>
  );
}

function OrderNote({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const errorId = `${useId()}-error`;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="customerNote">
        Order note <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>
      <textarea
        id="customerNote"
        name="customerNote"
        rows={3}
        maxLength={500}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Delivery instructions, gift message…"
        className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** A radio button styled as a selectable card. */
function ChoiceCard({
  name,
  checked,
  onChange,
  title,
  detail,
  aside,
  disabled,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  detail?: string;
  aside?: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors",
        checked && "border-primary ring-1 ring-primary",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="mt-1 size-4 shrink-0 accent-primary"
      />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
      </span>
      {aside && <span className="font-medium tabular-nums">{aside}</span>}
    </label>
  );
}

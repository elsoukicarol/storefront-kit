import { CircleAlertIcon, CircleCheckIcon, ClockIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AccountSkeleton } from "@/components/storefront/account/account-page";
import { OrderStatusBadge } from "@/components/storefront/account/order-status-badge";
import { OrderDetails } from "@/components/storefront/order/order-details";
import { OrderTracking } from "@/components/storefront/order/tracking";
import {
  ClearPurchasedItems,
  PaymentPoller,
} from "@/components/storefront/order/order-status-client";
import { Button } from "@/components/ui/button";
import { formatOrderNumber, PAYMENT_METHOD_LABEL } from "@/lib/orders/format";
import {
  getOrderByToken,
  getOrderNumberPrefix,
  getPaymentInstructions,
  toOrderDetails,
} from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

// The URL is a secret link: keep it out of search engines and referrers.
export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function OrderView({ params, searchParams }: PageProps<"/order/[token]">) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const order = await getOrderByToken(token);
  if (!order) notFound();

  const [brand, prefix] = await Promise.all([getBrand(), getOrderNumberPrefix()]);
  const number = formatOrderNumber(order.number, prefix);
  const cancelled = order.status === "CANCELLED";
  const fromCheckout = query.from === "checkout";
  // A payment link from the store (manual order) that hasn't been used yet.
  const payable =
    !cancelled &&
    !fromCheckout &&
    order.source === "ADMIN" &&
    order.status === "PENDING" &&
    order.paymentStatus === "UNPAID" &&
    !!order.paymentLinkUrl &&
    !!order.reservationExpiresAt &&
    order.reservationExpiresAt > new Date();
  const confirming =
    !cancelled && !payable && order.paymentStatus === "UNPAID" && order.paymentProvider !== null;
  const awaitingOffline =
    order.paymentStatus === "AWAITING" &&
    (order.paymentMethod === "BANK_TRANSFER" || order.paymentMethod === "CASH_ON_DELIVERY");
  const instructions = awaitingOffline
    ? await getPaymentInstructions(order.paymentMethod as "BANK_TRANSFER" | "CASH_ON_DELIVERY")
    : null;

  const heading = cancelled
    ? "This order was cancelled"
    : payable
      ? "Your order is ready to pay"
      : confirming
        ? "Confirming your payment…"
        : fromCheckout
          ? "Thank you for your order!"
          : `Order ${number}`;
  const Icon = cancelled ? CircleAlertIcon : confirming || payable ? ClockIcon : CircleCheckIcon;

  return (
    <article className="space-y-10">
      <ClearPurchasedItems
        orderKey={order.id}
        variantIds={order.items.flatMap((i) => (i.variantId ? [i.variantId] : []))}
        active={fromCheckout && !cancelled && !confirming}
      />
      <header className="space-y-4">
        <div className="flex items-start gap-3">
          <Icon
            className={
              cancelled
                ? "mt-1 size-7 shrink-0 text-destructive"
                : "mt-1 size-7 shrink-0 text-primary-text"
            }
            aria-hidden
          />
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{heading}</h1>
            <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
              <span>Order {number}</span>
              <OrderStatusBadge status={order.status} paymentStatus={order.paymentStatus} />
            </div>
          </div>
        </div>

        <div aria-live="polite" className="space-y-2">
          {payable ? (
            <div className="space-y-3">
              <p className="text-muted-foreground">
                {brand.name} put this order together for you. Pay securely online to confirm it.
              </p>
              <Button asChild size="lg">
                <a href={`/order/${token}/pay`}>Pay now</a>
              </Button>
            </div>
          ) : confirming ? (
            <>
              <p className="text-muted-foreground">
                We&apos;re waiting for the payment provider to confirm your payment. This usually
                takes a few seconds.
              </p>
              <PaymentPoller active />
            </>
          ) : cancelled ? (
            <p className="text-muted-foreground">
              Nothing was charged for this order. If you think this is a mistake, contact{" "}
              <a href={`mailto:${brand.contact.email}`} className="underline underline-offset-4">
                {brand.contact.email}
              </a>
              .
            </p>
          ) : (
            <p className="text-muted-foreground">
              We&apos;ve sent a confirmation to <strong>{order.email}</strong>. We&apos;ll email you
              again when your order ships.
            </p>
          )}
        </div>

        {instructions && (
          <section
            aria-labelledby="pay-heading"
            className="rounded-lg border bg-muted/40 p-4 text-sm"
          >
            <h2 id="pay-heading" className="mb-1 font-semibold">
              How to pay: {PAYMENT_METHOD_LABEL[order.paymentMethod]}
            </h2>
            <p className="whitespace-pre-line">{instructions}</p>
            <p className="mt-2">
              Please use <strong>{number}</strong> as the payment reference.
            </p>
          </section>
        )}
      </header>

      <OrderTracking shipments={order.shipments} locale={brand.currency.locale} />

      <OrderDetails order={toOrderDetails(order)} locale={brand.currency.locale} />

      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/collections/all">Continue shopping</Link>
        </Button>
        {order.userId && (
          <Button asChild variant="outline">
            <Link href={`/account/orders/${order.number}`}>View in your account</Link>
          </Button>
        )}
      </div>
    </article>
  );
}

export default function OrderPage(props: PageProps<"/order/[token]">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Suspense fallback={<AccountSkeleton />}>
        <OrderView {...props} />
      </Suspense>
    </div>
  );
}

import { CheckIcon, ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { cn } from "cn";

import { AccountSkeleton } from "@/components/storefront/account/account-page";
import { AddressLines } from "@/components/storefront/account/address-card";
import { OrderStatusBadge } from "@/components/storefront/account/order-status-badge";
import { customerTimeline } from "@/lib/orders/customer-status";
import { formatMoney } from "@/lib/money/money";
import { getOrder } from "@/server/account/queries";
import { requireUser } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export async function generateMetadata({
  params,
}: PageProps<"/account/orders/[number]">): Promise<Metadata> {
  const { number } = await params;
  return { title: `Order #${number}` };
}

const PAYMENT_LABEL = {
  STRIPE: "Card / online payment",
  CASH_ON_DELIVERY: "Cash on delivery",
  BANK_TRANSFER: "Bank transfer",
  MANUAL: "Manual payment",
} as const;

async function OrderDetail({ params }: PageProps<"/account/orders/[number]">) {
  const { number: raw } = await params;
  const number = Number(raw);
  const user = await requireUser(`/account/orders/${encodeURIComponent(raw)}`);
  if (!Number.isInteger(number) || number <= 0) notFound();
  const [order, brand] = await Promise.all([getOrder(user, number), getBrand()]);
  if (!order) notFound();

  const locale = brand.currency.locale;
  const money = (cents: number) => formatMoney(cents, order.currency, locale);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const timeline = customerTimeline(order);

  return (
    <article className="space-y-10">
      <header className="space-y-3">
        <Link href="/account/orders" className="text-sm text-muted-foreground hover:underline">
          ← All orders
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Order #{order.number}
          </h1>
          <OrderStatusBadge status={order.status} paymentStatus={order.paymentStatus} />
        </div>
        <p className="text-muted-foreground">
          Placed on {dateFormat.format(order.placedAt ?? order.createdAt)}
        </p>
      </header>

      <section aria-labelledby="progress-heading">
        <h2 id="progress-heading" className="sr-only">
          Progress
        </h2>
        <ol className="grid gap-4 sm:grid-cols-4">
          {timeline.map((step) => (
            <li key={step.key} className="flex items-center gap-3 sm:flex-col sm:items-start">
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border",
                  step.done && "border-primary bg-primary text-primary-foreground",
                  step.key === "cancelled" && "border-destructive bg-destructive text-background",
                )}
                aria-hidden
              >
                {step.done && <CheckIcon className="size-4" />}
              </span>
              <span className="text-sm">
                <span className={cn("block font-medium", !step.done && "text-muted-foreground")}>
                  {step.label}
                </span>
                <span className="text-muted-foreground">
                  {step.at ? dateFormat.format(step.at) : step.done ? "" : "Pending"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {order.shipments.length > 0 && (
        <section aria-labelledby="tracking-heading" className="rounded-lg border p-4">
          <h2 id="tracking-heading" className="mb-3 font-semibold">
            Tracking
          </h2>
          <ul className="space-y-2 text-sm">
            {order.shipments.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium">{s.carrier}</span>
                {s.trackingUrl ? (
                  <a
                    href={s.trackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline underline-offset-4"
                  >
                    {s.trackingNumber}
                    <ExternalLinkIcon className="size-3.5" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : (
                  <span className="font-mono">{s.trackingNumber}</span>
                )}
                <span className="text-muted-foreground">
                  shipped {dateFormat.format(s.shippedAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="items-heading">
        <h2 id="items-heading" className="mb-2 text-lg font-semibold">
          Items
        </h2>
        <ul className="divide-y border-y">
          {order.items.map((item) => {
            const product = item.variant?.product;
            const href = product?.status === "ACTIVE" ? `/products/${product.slug}` : null;
            return (
              <li key={item.id} className="flex gap-4 py-4">
                <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
                  {item.imageUrl && (
                    <Image
                      src={item.imageUrl}
                      alt=""
                      fill
                      sizes="64px"
                      unoptimized={item.imageUrl.endsWith(".svg")}
                      className="object-cover"
                    />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-2">
                  <div>
                    {href ? (
                      <Link href={href} className="font-medium hover:underline">
                        {item.productTitle}
                      </Link>
                    ) : (
                      <span className="font-medium">{item.productTitle}</span>
                    )}
                    {item.variantTitle && (
                      <p className="text-sm text-muted-foreground">{item.variantTitle}</p>
                    )}
                    <p className="text-sm text-muted-foreground">
                      {item.quantity} × {money(item.unitPriceCents)}
                    </p>
                    {item.refundedQuantity > 0 && (
                      <p className="text-sm text-destructive">{item.refundedQuantity} refunded</p>
                    )}
                  </div>
                  <p className="font-medium tabular-nums">{money(item.totalCents)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid gap-8 md:grid-cols-2">
        <section aria-labelledby="summary-heading">
          <h2 id="summary-heading" className="mb-3 text-lg font-semibold">
            Summary
          </h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{money(order.subtotalCents)}</dd>
            </div>
            {order.discounts.map((d, i) => (
              <div key={i} className="flex justify-between">
                <dt className="text-muted-foreground">
                  Discount{d.code ? ` (${d.code})` : `: ${d.title}`}
                </dt>
                <dd className="tabular-nums">−{money(d.amountCents)}</dd>
              </div>
            ))}
            {order.discounts.length === 0 && order.discountCents > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Discount</dt>
                <dd className="tabular-nums">−{money(order.discountCents)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                Shipping{order.shippingMethodName ? ` (${order.shippingMethodName})` : ""}
              </dt>
              <dd className="tabular-nums">
                {order.shippingCents === 0 ? "Free" : money(order.shippingCents)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                {order.pricesIncludeTax ? "Tax (included)" : "Tax"}
              </dt>
              <dd className="tabular-nums">{money(order.taxCents)}</dd>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{money(order.totalCents)}</dd>
            </div>
            {order.refunds.map((r) => (
              <div key={r.id} className="flex justify-between text-destructive">
                <dt>Refunded {dateFormat.format(r.createdAt)}</dt>
                <dd className="tabular-nums">−{money(r.amountCents)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">
            Paid with: {PAYMENT_LABEL[order.paymentMethod]}
          </p>
        </section>

        <section aria-labelledby="addresses-heading" className="grid gap-6 sm:grid-cols-2">
          <h2 id="addresses-heading" className="sr-only">
            Addresses
          </h2>
          {order.shippingAddress && (
            <div>
              <h3 className="mb-2 font-semibold">Shipping address</h3>
              <AddressLines address={order.shippingAddress} locale={locale} />
            </div>
          )}
          {order.billingAddress && (
            <div>
              <h3 className="mb-2 font-semibold">Billing address</h3>
              <AddressLines address={order.billingAddress} locale={locale} />
            </div>
          )}
        </section>
      </div>

      <p className="text-sm text-muted-foreground">
        Questions about this order? Email{" "}
        <a
          href={`mailto:${brand.contact.email}?subject=Order%20%23${order.number}`}
          className="underline underline-offset-4"
        >
          {brand.contact.email}
        </a>{" "}
        and mention order #{order.number}.
      </p>
    </article>
  );
}

export default function OrderPage(props: PageProps<"/account/orders/[number]">) {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <OrderDetail {...props} />
    </Suspense>
  );
}

import { CheckIcon, ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { cn } from "cn";

import { AccountSkeleton } from "@/components/storefront/account/account-page";
import { OrderStatusBadge } from "@/components/storefront/account/order-status-badge";
import { OrderDetails } from "@/components/storefront/order/order-details";
import { customerTimeline } from "@/lib/orders/customer-status";
import { getOrder } from "@/server/account/queries";
import { requireUser } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export async function generateMetadata({
  params,
}: PageProps<"/account/orders/[number]">): Promise<Metadata> {
  const { number } = await params;
  return { title: `Order #${number}` };
}

async function OrderDetail({ params }: PageProps<"/account/orders/[number]">) {
  const { number: raw } = await params;
  const number = Number(raw);
  const user = await requireUser(`/account/orders/${encodeURIComponent(raw)}`);
  if (!Number.isInteger(number) || number <= 0) notFound();
  const [order, brand] = await Promise.all([getOrder(user, number), getBrand()]);
  if (!order) notFound();

  const locale = brand.currency.locale;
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

      <OrderDetails order={order.details} locale={locale} />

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

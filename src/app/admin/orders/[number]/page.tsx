import { ExternalLinkIcon, FileTextIcon, PackageCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminPageHeader, Panel, ToneBadge } from "@/components/admin/page";
import { DraftActions, PaymentLinkActions } from "@/components/admin/orders/draft-actions";
import {
  OrderNoteForm,
  OrderStatusActions,
  ShipOrderDialog,
} from "@/components/admin/orders/order-actions";
import { RefundDialog } from "@/components/admin/orders/refund-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/money/money";
import { addressLines, formatOrderNumber, PAYMENT_METHOD_LABEL } from "@/lib/orders/format";
import {
  availableActions,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_TONE,
  refundableCents,
  refundGoesThroughProvider,
} from "@/lib/orders/workflow";
import { can } from "@/lib/permissions/permissions";
import { getAdminOrder, type AdminOrder } from "@/server/admin/orders/queries";
import { requirePermission } from "@/server/auth/session";
import { env } from "@/server/env";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Order" };

const EVENT_LABEL: Record<string, string> = {
  CREATED: "Created",
  PAID: "Paid",
  PAYMENT_PROCESSING: "Payment",
  PAYMENT_FAILED: "Payment failed",
  AMOUNT_MISMATCH: "Check amount",
  PAID_AFTER_CANCEL: "Needs attention",
  STATUS_CHANGED: "Status",
  SHIPPED: "Shipped",
  REFUNDED: "Refund",
  REFUND_FAILED: "Refund failed",
  CANCELLED: "Cancelled",
  NOTE: "Note",
  EMAIL_SENT: "Email",
  EMAIL_FAILED: "Email failed",
  PAYMENT_LINK: "Payment link",
  DRAFT_UPDATED: "Draft",
};

const ATTENTION = new Set([
  "AMOUNT_MISMATCH",
  "PAID_AFTER_CANCEL",
  "PAYMENT_FAILED",
  "REFUND_FAILED",
  "EMAIL_FAILED",
]);

function AddressCard({
  title,
  address,
  locale,
}: {
  title: string;
  address: AdminOrder["shippingAddress"];
  locale: string;
}) {
  return (
    <Panel title={title}>
      <div className="px-4 py-3 text-sm">
        {address ? (
          addressLines(address, locale).map((line, i) => <p key={i}>{line}</p>)
        ) : (
          <p className="text-muted-foreground">None</p>
        )}
      </div>
    </Panel>
  );
}

async function Order({ params }: PageProps<"/admin/orders/[number]">) {
  const { number: raw } = await params;
  const path = `/admin/orders/${raw}`;
  const user = await requirePermission("orders.read", path);
  const number = Number(raw);
  if (!Number.isSafeInteger(number) || number < 1) notFound();
  const [order, brand, prefix] = await Promise.all([
    getAdminOrder(number),
    getBrand(),
    getOrderNumberPrefix(),
  ]);
  if (!order) notFound();

  const locale = brand.currency.locale;
  const money = (cents: number) => formatMoney(cents, order.currency, locale);
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const title = `${order.status === "DRAFT" ? "Draft " : "Order "}${formatOrderNumber(order.number, prefix)}`;
  const actions = availableActions(order);
  const refundable = refundableCents(order);
  const allowed = {
    fulfill: can(user.role, "orders.fulfill"),
    cancel: can(user.role, "orders.cancel"),
    refund: can(user.role, "orders.refund"),
    create: can(user.role, "orders.create"),
  };
  const isDraft = order.status === "DRAFT";
  const linkOpen =
    order.status === "PENDING" &&
    order.paymentStatus === "UNPAID" &&
    !!order.paymentLinkUrl &&
    !!order.reservationExpiresAt &&
    order.reservationExpiresAt > new Date();
  const payUrl = new URL(`/order/${order.accessToken}/pay`, env().NEXT_PUBLIC_SITE_URL).toString();
  const refunds = order.refunds.filter((r) => r.status !== "FAILED");
  const discounts = order.discounts.filter((d) => d.type !== "FREE_SHIPPING");

  return (
    <>
      <AdminPageHeader
        title={title}
        back={
          isDraft
            ? { href: "/admin/orders/drafts", label: "Draft orders" }
            : { href: "/admin/orders", label: "Orders" }
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ToneBadge tone={ORDER_STATUS_TONE[order.status]}>
              {ORDER_STATUS_LABEL[order.status]}
            </ToneBadge>
            {!isDraft && (
              <ToneBadge tone={PAYMENT_STATUS_TONE[order.paymentStatus]}>
                {PAYMENT_STATUS_LABEL[order.paymentStatus]}
              </ToneBadge>
            )}
            <span>
              {dateTime.format(order.placedAt ?? order.createdAt)}
              {order.source === "ADMIN" ? " · created in the admin" : ""}
            </span>
          </span>
        }
        actions={
          isDraft ? (
            allowed.create && (
              <DraftActions
                orderId={order.id}
                number={order.number}
                email={order.email}
                total={money(order.totalCents)}
              />
            )
          ) : (
            <>
              <Button asChild variant="outline">
                <a
                  href={`/api/admin/orders/${order.number}/invoice`}
                  target="_blank"
                  rel="noopener"
                >
                  <FileTextIcon /> Invoice
                </a>
              </Button>
              <Button asChild variant="outline">
                <a
                  href={`/api/admin/orders/${order.number}/packing-slip`}
                  target="_blank"
                  rel="noopener"
                >
                  <PackageCheckIcon /> Packing slip
                </a>
              </Button>
              <OrderStatusActions
                orderId={order.id}
                actions={actions}
                can={allowed}
                paymentMethodLabel={PAYMENT_METHOD_LABEL[order.paymentMethod]}
                refundable={refundable > 0 ? money(refundable) : null}
              />
            </>
          )
        }
      />

      {order.events.some((e) => e.type === "PAID_AFTER_CANCEL") &&
        order.status === "CANCELLED" &&
        refundable > 0 && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm"
          >
            This order was paid after it had been cancelled. Refund the customer, or contact them
            about shipping it.
          </p>
        )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-6 self-start">
          <Panel
            title={`Items (${order.items.reduce((n, i) => n + i.quantity, 0)})`}
            actions={
              !isDraft &&
              allowed.fulfill &&
              actions.ship && (
                <ShipOrderDialog orderId={order.id} again={order.shipments.length > 0} />
              )
            }
          >
            <ul className="divide-y">
              {order.items.map((item) => (
                <li key={item.id} className="flex gap-3 px-4 py-3 text-sm">
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
                    {item.imageUrl && (
                      <Image
                        src={item.imageUrl}
                        alt=""
                        fill
                        sizes="48px"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    {item.variant?.product ? (
                      <Link
                        href={`/admin/products/${item.variant.product.id}`}
                        className="font-medium hover:underline"
                      >
                        {item.productTitle}
                      </Link>
                    ) : (
                      <p className="font-medium">{item.productTitle}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {[item.variantTitle, item.sku && `SKU ${item.sku}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {item.refundedQuantity > 0 && (
                      <ToneBadge tone="muted">{item.refundedQuantity} refunded</ToneBadge>
                    )}
                  </div>
                  <p className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {money(item.unitPriceCents)} × {item.quantity}
                  </p>
                  <p className="w-24 text-right font-medium tabular-nums">
                    {money(item.unitPriceCents * item.quantity)}
                  </p>
                </li>
              ))}
            </ul>
            {order.shipments.length > 0 && (
              <div className="border-t px-4 py-3">
                <h3 className="mb-2 text-sm font-medium">Shipments</h3>
                <ul className="grid gap-2 text-sm">
                  {order.shipments.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        {s.carrier} · <span className="font-mono">{s.trackingNumber}</span>
                      </span>
                      <span className="text-muted-foreground">{dateTime.format(s.shippedAt)}</span>
                      {s.trackingUrl && (
                        <a
                          href={s.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 underline"
                        >
                          Track <ExternalLinkIcon className="size-3.5" aria-hidden />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <Panel
            title="Payment"
            description={`${PAYMENT_METHOD_LABEL[order.paymentMethod]}${order.paymentProvider === "test" ? " (test mode)" : ""}`}
            actions={
              !isDraft &&
              allowed.refund &&
              actions.refund && (
                <RefundDialog
                  orderId={order.id}
                  currency={order.currency}
                  locale={locale}
                  online={refundGoesThroughProvider(order)}
                  order={{
                    totalCents: order.totalCents,
                    refundedCents:
                      order.refundedCents +
                      order.refunds
                        .filter((r) => r.status === "PENDING")
                        .reduce((n, r) => n + r.amountCents, 0),
                    shippingCents: order.shippingCents,
                    taxCents: order.taxCents,
                    pricesIncludeTax: order.pricesIncludeTax,
                  }}
                  items={order.items.map((i) => ({
                    id: i.id,
                    quantity: i.quantity,
                    refundedQuantity: i.refundedQuantity,
                    totalCents: i.totalCents,
                    taxCents: i.taxCents,
                    title: i.productTitle,
                    variantTitle: i.variantTitle,
                    restockable: !!i.variantId,
                  }))}
                />
              )
            }
          >
            <dl className="grid gap-1.5 px-4 py-3 text-sm [&_dd]:tabular-nums [&>div]:flex [&>div]:justify-between">
              <div>
                <dt>Subtotal</dt>
                <dd>{money(order.subtotalCents)}</dd>
              </div>
              {discounts.map((d, i) => (
                <div key={i}>
                  <dt>{d.code ? `Discount (${d.code})` : d.title}</dt>
                  <dd>−{money(d.amountCents)}</dd>
                </div>
              ))}
              <div>
                <dt>
                  Shipping
                  {order.shippingMethodName ? ` (${order.shippingMethodName})` : ""}
                  {order.discounts.some((d) => d.type === "FREE_SHIPPING")
                    ? " · free-shipping discount"
                    : ""}
                </dt>
                <dd>{money(order.shippingCents)}</dd>
              </div>
              {order.taxCents > 0 && (
                <div>
                  <dt>{order.pricesIncludeTax ? "Includes tax" : "Tax"}</dt>
                  <dd>{money(order.taxCents)}</dd>
                </div>
              )}
              <div className="border-t pt-1.5 font-medium">
                <dt>Total</dt>
                <dd>{money(order.totalCents)}</dd>
              </div>
              {refunds.map((r) => (
                <div key={r.id} className="text-muted-foreground">
                  <dt>
                    Refund {dateTime.format(r.createdAt)}
                    {r.status === "PENDING" ? " (processing)" : ""}
                    {r.restock ? " · restocked" : ""}
                  </dt>
                  <dd>−{money(r.amountCents)}</dd>
                </div>
              ))}
              {order.refundedCents > 0 && (
                <div className="font-medium">
                  <dt>Net paid</dt>
                  <dd>{money(order.totalCents - order.refundedCents)}</dd>
                </div>
              )}
            </dl>
            {linkOpen && allowed.create && (
              <div className="grid gap-2 border-t px-4 py-3 text-sm">
                <p>
                  Waiting for the customer to pay online. The link works until{" "}
                  {dateTime.format(order.reservationExpiresAt!)}.
                </p>
                <PaymentLinkActions orderId={order.id} payUrl={payUrl} />
              </div>
            )}
          </Panel>

          {!isDraft || order.events.length > 0 ? (
            <Panel title="Timeline">
              {allowed.fulfill && (
                <div className="border-b px-4 py-3">
                  <OrderNoteForm orderId={order.id} />
                </div>
              )}
              <ol className="grid gap-3 px-4 py-3 text-sm">
                {order.events.map((e) => (
                  <li key={e.id} className="grid gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <ToneBadge
                        tone={
                          ATTENTION.has(e.type) ? "danger" : e.type === "NOTE" ? "default" : "muted"
                        }
                      >
                        {EVENT_LABEL[e.type] ?? e.type}
                      </ToneBadge>
                      <time
                        className="text-xs text-muted-foreground"
                        dateTime={e.createdAt.toISOString()}
                      >
                        {dateTime.format(e.createdAt)}
                        {e.actor ? ` · ${e.actor}` : ""}
                      </time>
                    </div>
                    <p className="whitespace-pre-line">{e.message}</p>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}
        </div>

        <div className="grid gap-6 self-start">
          <Panel title="Customer">
            <div className="grid gap-1 px-4 py-3 text-sm">
              {order.customer ? (
                <>
                  {can(user.role, "customers.read") ? (
                    <Link
                      href={`/admin/customers/${order.customer.id}`}
                      className="font-medium hover:underline"
                    >
                      {order.customer.name ?? order.customer.email}
                    </Link>
                  ) : (
                    <p className="font-medium">{order.customer.name ?? order.customer.email}</p>
                  )}
                  <p className="text-muted-foreground">
                    {order.customer._count.orders} order
                    {order.customer._count.orders === 1 ? "" : "s"}
                    {!order.customer.isActive ? " · account disabled" : ""}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground">Guest checkout</p>
              )}
              <a
                href={`mailto:${order.email}`}
                className="break-all underline-offset-2 hover:underline"
              >
                {order.email}
              </a>
              {order.phone && <p>{order.phone}</p>}
            </div>
          </Panel>
          {order.customerNote && (
            <Panel title="Customer note">
              <p className="px-4 py-3 text-sm whitespace-pre-line">{order.customerNote}</p>
            </Panel>
          )}
          <AddressCard title="Shipping address" address={order.shippingAddress} locale={locale} />
          <AddressCard title="Billing address" address={order.billingAddress} locale={locale} />
        </div>
      </div>
    </>
  );
}

export default function OrderPage(props: PageProps<"/admin/orders/[number]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <Order {...props} />
    </Suspense>
  );
}

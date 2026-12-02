import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { AccountPageHeader, AccountSkeleton } from "@/components/storefront/account/account-page";
import { OrderStatusBadge } from "@/components/storefront/account/order-status-badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money/money";
import { getOrders } from "@/server/account/queries";
import { requireUser } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Orders" };

async function OrderList({ searchParams }: PageProps<"/account/orders">) {
  const [user, params, brand] = await Promise.all([
    requireUser("/account/orders"),
    searchParams,
    getBrand(),
  ]);
  const requested = Number(params.page);
  const page = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 1000) : 1;
  const { orders, total, pageCount } = await getOrders(user, page);
  const locale = brand.currency.locale;
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <>
      <AccountPageHeader
        title="Orders"
        description={total === 0 ? undefined : `${total} order${total === 1 ? "" : "s"}`}
      />
      {orders.length === 0 ? (
        <div className="rounded-lg border p-8 text-center">
          <p className="mb-4 text-muted-foreground">You haven&apos;t placed any orders yet.</p>
          <Button asChild>
            <Link href="/collections/all">Start shopping</Link>
          </Button>
        </div>
      ) : (
        <ul className="space-y-4" data-testid="order-list">
          {orders.map((order) => (
            <li key={order.id} className="rounded-lg border">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3 text-sm">
                <dl className="flex flex-wrap gap-x-8 gap-y-1">
                  <div>
                    <dt className="text-muted-foreground">Order</dt>
                    <dd className="font-medium">#{order.number}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Placed</dt>
                    <dd>{dateFormat.format(order.placedAt ?? order.createdAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Total</dt>
                    <dd className="tabular-nums">
                      {formatMoney(order.totalCents, order.currency, locale)}
                    </dd>
                  </div>
                </dl>
                <OrderStatusBadge status={order.status} paymentStatus={order.paymentStatus} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 p-4">
                <ul className="flex -space-x-2" aria-label="Items">
                  {order.items.map((item, i) => (
                    <li
                      key={i}
                      className="relative size-12 overflow-hidden rounded-md border-2 border-background bg-muted"
                    >
                      {item.imageUrl && (
                        <Image
                          src={item.imageUrl}
                          alt={item.productTitle}
                          fill
                          sizes="48px"
                          unoptimized={item.imageUrl.endsWith(".svg")}
                          className="object-cover"
                        />
                      )}
                    </li>
                  ))}
                  {order._count.items > order.items.length && (
                    <li className="flex size-12 items-center justify-center rounded-md border-2 border-background bg-muted text-xs text-muted-foreground">
                      +{order._count.items - order.items.length}
                    </li>
                  )}
                </ul>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/account/orders/${order.number}`}>
                    View order<span className="sr-only"> #{order.number}</span>
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pageCount > 1 && (
        <nav aria-label="Pagination" className="mt-8 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link
              href={`/account/orders?page=${page - 1}`}
              className="underline underline-offset-4"
            >
              Newer orders
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Page {page} of {pageCount}
          </span>
          {page < pageCount ? (
            <Link
              href={`/account/orders?page=${page + 1}`}
              className="underline underline-offset-4"
            >
              Older orders
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}

export default function OrdersPage(props: PageProps<"/account/orders">) {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <OrderList {...props} />
    </Suspense>
  );
}

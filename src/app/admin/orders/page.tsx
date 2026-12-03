import { PlusIcon, ShoppingBagIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { cn } from "cn";

import {
  AdminPageHeader,
  EmptyState,
  Panel,
  SortHeader,
  TablePagination,
  ToneBadge,
} from "@/components/admin/page";
import { OrderRangeFilters } from "@/components/admin/orders/range-filters";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { parseTableParams, tableHref } from "@/lib/admin/table-params";
import { formatMoney } from "@/lib/money/money";
import { ORDER_FILTERS, ORDER_SORTS } from "@/lib/orders/admin-filters";
import { formatOrderNumber } from "@/lib/orders/format";
import {
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_TONE,
} from "@/lib/orders/workflow";
import { can } from "@/lib/permissions/permissions";
import { listOrders, orderCounts } from "@/server/admin/orders/queries";
import { requirePermission } from "@/server/auth/session";
import { db } from "@/server/db";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Orders" };

const PATH = "/admin/orders";

function currencySymbol(currency: string, locale: string) {
  return (
    new Intl.NumberFormat(locale, { style: "currency", currency })
      .formatToParts(0)
      .find((p) => p.type === "currency")?.value ?? currency
  );
}

async function Orders({ searchParams }: PageProps<"/admin/orders">) {
  const user = await requirePermission("orders.read", PATH);
  const raw = await searchParams;
  const params = parseTableParams(raw, {
    sorts: ORDER_SORTS,
    defaultSort: "date",
    filters: ORDER_FILTERS,
  });
  const [brand, prefix] = await Promise.all([getBrand(), getOrderNumberPrefix()]);
  const ctx = { prefix, currency: brand.currency.base };
  const [{ rows, total }, counts, customer] = await Promise.all([
    listOrders(params, ctx),
    orderCounts(),
    params.filters.customer
      ? db.user.findUnique({
          where: { id: params.filters.customer },
          select: { name: true, email: true },
        })
      : null,
  ]);
  const locale = brand.currency.locale;
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  const quick = [
    { label: "All", status: undefined, payment: undefined },
    { label: `To fulfil (${counts.toFulfil})`, status: "open", payment: undefined },
    {
      label: `Awaiting payment (${counts.awaitingPayment})`,
      status: "PENDING",
      payment: "AWAITING",
    },
  ];

  return (
    <>
      <AdminPageHeader
        title="Orders"
        description={`${counts.toFulfil} to fulfil · ${counts.awaitingPayment} awaiting payment`}
        actions={
          can(user.role, "orders.create") && (
            <Button asChild>
              <Link href="/admin/orders/new">
                <PlusIcon /> Create order
              </Link>
            </Button>
          )
        }
      />
      <nav aria-label="Quick filters" className="mb-3 flex flex-wrap gap-2">
        {quick.map((q) => {
          const current =
            (params.filters.status ?? undefined) === q.status &&
            (params.filters.payment ?? undefined) === q.payment;
          return (
            <Link
              key={q.label}
              href={tableHref(PATH, params, {
                page: 1,
                filters: { status: q.status, payment: q.payment },
              })}
              aria-current={current ? "page" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm hover:bg-muted",
                current && "border-primary bg-primary/10 text-primary-text",
              )}
            >
              {q.label}
            </Link>
          );
        })}
      </nav>
      <Panel>
        <TableToolbar
          placeholder="Search by order number, email or name"
          filters={[
            {
              name: "status",
              label: "Status",
              options: [
                { value: "open", label: "To fulfil" },
                ...(
                  ["PENDING", "PAID", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"] as const
                ).map((s) => ({ value: s, label: ORDER_STATUS_LABEL[s] })),
              ],
            },
            {
              name: "payment",
              label: "Payment",
              options: (
                ["UNPAID", "AWAITING", "PAID", "PARTIALLY_REFUNDED", "REFUNDED", "FAILED"] as const
              ).map((s) => ({ value: s, label: PAYMENT_STATUS_LABEL[s] })),
            },
          ]}
        />
        <OrderRangeFilters currencySymbol={currencySymbol(brand.currency.base, locale)} />
        {customer && (
          <p className="flex items-center gap-2 border-b px-3 py-2 text-sm">
            Orders from <strong>{customer.name ?? customer.email}</strong>
            <Link
              href={tableHref(PATH, params, { page: 1, filters: { customer: undefined } })}
              className="text-muted-foreground underline"
            >
              Show all customers
            </Link>
          </p>
        )}
        {rows.length === 0 ? (
          total === 0 && !params.q && Object.keys(params.filters).length === 0 ? (
            <EmptyState
              icon={<ShoppingBagIcon />}
              title="No orders yet"
              description="Orders placed in your store show up here. You can also create one for a phone or social-media sale."
            />
          ) : (
            <EmptyState
              title="No orders match"
              description="Try a different search or clear the filters."
            />
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">
                    <SortHeader label="Order" sort="number" path={PATH} params={params} />
                  </th>
                  <th className="hidden px-3 py-2 font-medium md:table-cell">
                    <SortHeader label="Date" sort="date" path={PATH} params={params} />
                  </th>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Payment</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="hidden px-3 py-2 text-right font-medium lg:table-cell">Items</th>
                  <th className="px-3 py-2 text-right font-medium">
                    <SortHeader label="Total" sort="total" path={PATH} params={params} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
                  <tr key={order.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="px-3 py-2 font-medium">
                      <Link href={`${PATH}/${order.number}`} className="hover:underline">
                        {formatOrderNumber(order.number, prefix)}
                      </Link>
                      {order.source === "ADMIN" && (
                        <span className="ml-1.5 text-xs text-muted-foreground">manual</span>
                      )}
                      <div className="text-xs text-muted-foreground md:hidden">
                        {dateFormat.format(order.createdAt)}
                      </div>
                    </td>
                    <td className="hidden px-3 py-2 whitespace-nowrap text-muted-foreground md:table-cell">
                      {dateFormat.format(order.createdAt)}
                    </td>
                    <td className="max-w-56 px-3 py-2">
                      <div className="truncate">{order.customerName ?? order.email}</div>
                      {order.customerName && (
                        <div className="truncate text-xs text-muted-foreground">{order.email}</div>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 sm:table-cell">
                      <ToneBadge tone={PAYMENT_STATUS_TONE[order.paymentStatus]}>
                        {PAYMENT_STATUS_LABEL[order.paymentStatus]}
                      </ToneBadge>
                    </td>
                    <td className="px-3 py-2">
                      <ToneBadge tone={ORDER_STATUS_TONE[order.status]}>
                        {ORDER_STATUS_LABEL[order.status]}
                      </ToneBadge>
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums lg:table-cell">
                      {order._count.items}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {formatMoney(order.totalCents, order.currency, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination path={PATH} params={params} total={total} />
      </Panel>
    </>
  );
}

export default function OrdersPage(props: PageProps<"/admin/orders">) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <Orders {...props} />
    </Suspense>
  );
}

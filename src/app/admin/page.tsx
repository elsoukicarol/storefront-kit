import {
  ArrowDownRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  DownloadIcon,
  PlusIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { cn } from "cn";

import { RangePicker } from "@/components/admin/dashboard/range-picker";
import { SalesChart } from "@/components/admin/dashboard/sales-chart";
import { OnboardingChecklist } from "@/components/admin/dashboard/onboarding";
import { AdminPageHeader, EmptyState, Panel, ToneBadge } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  change,
  conversionRate,
  DEFAULT_RANGE,
  foldTail,
  parseRange,
  rangeBounds,
  rangeLabel,
  rangeQuery,
} from "@/lib/analytics/range";
import { formatMoney } from "@/lib/money/money";
import { formatOrderNumber } from "@/lib/orders/format";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE } from "@/lib/orders/workflow";
import { can } from "@/lib/permissions/permissions";
import {
  attentionCounts,
  grossProfit,
  recentOrders,
  salesByCategory,
  salesOverview,
  topCustomers,
  topProducts,
} from "@/server/admin/analytics";
import { inventorySummary } from "@/server/admin/inventory/queries";
import { getProductCounts } from "@/server/admin/products/queries";
import { requirePermission } from "@/server/auth/session";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Dashboard" };

function Delta({ value, label }: { value: number | null; label: string }) {
  if (value === null) return <p className="mt-1 text-xs text-muted-foreground">No data {label}</p>;
  const pct = Math.round(value * 100);
  const Icon = pct > 0 ? ArrowUpRightIcon : pct < 0 ? ArrowDownRightIcon : ArrowRightIcon;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      <Icon className="mr-0.5 inline size-3.5 align-[-3px] text-foreground" aria-hidden />
      <span className="font-medium text-foreground">
        {pct > 0 ? "+" : ""}
        {pct}%
      </span>{" "}
      {label}
    </p>
  );
}

function Tile({
  label,
  value,
  delta,
  compareLabel,
  note,
}: {
  label: string;
  value: string;
  delta?: number | null;
  compareLabel: string;
  note?: string;
}) {
  return (
    <div className="rounded-lg border bg-background p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd>
        <p className="mt-1 text-2xl font-semibold">{value}</p>
        {delta !== undefined && <Delta value={delta} label={compareLabel} />}
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      </dd>
    </div>
  );
}

/** Ranked values as horizontal bars, each labelled with its value (one series, no legend). */
function BarList({
  rows,
  format,
  label,
}: {
  rows: { key: string; label: React.ReactNode; value: number; note?: string }[];
  format: (value: number) => string;
  label: string;
}) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  return (
    <ol aria-label={label} className="grid gap-3 p-4 text-sm">
      {rows.map((r) => (
        <li key={r.key} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="shrink-0 tabular-nums">
              {format(r.value)}
              {r.note && <span className="ml-1 text-xs text-muted-foreground">{r.note}</span>}
            </span>
          </div>
          <div className="h-2 rounded-sm bg-muted" aria-hidden>
            <div
              className="h-full rounded-sm bg-primary"
              style={{ width: `${max > 0 ? Math.max(1, (r.value / max) * 100) : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

function CsvLink({ report, query }: { report: string; query: string }) {
  return (
    <Button asChild variant="ghost" size="sm">
      <a href={`/api/admin/reports/${report}${query ? `?${query}` : ""}`} download>
        <DownloadIcon /> CSV
      </a>
    </Button>
  );
}

async function Dashboard({ searchParams }: PageProps<"/admin">) {
  const user = await requirePermission("dashboard.view", "/admin");
  const sp = await searchParams;
  const parsed = parseRange(sp);
  const range = parsed ?? DEFAULT_RANGE;
  const now = new Date();
  const bounds = rangeBounds(range, now);
  const showProfit = can(user.role, "analytics.viewProfit");
  const showCustomers = can(user.role, "customers.read");
  const canExport = can(user.role, "reports.export");
  const [
    brand,
    overview,
    top,
    categories,
    customers,
    profit,
    todo,
    stock,
    products,
    recent,
    prefix,
  ] = await Promise.all([
    getBrand(),
    salesOverview(bounds),
    topProducts(bounds),
    salesByCategory(bounds),
    showCustomers ? topCustomers(bounds) : [],
    showProfit ? grossProfit(bounds) : null,
    attentionCounts(),
    inventorySummary(),
    getProductCounts(),
    can(user.role, "orders.read") ? recentOrders() : [],
    getOrderNumberPrefix(),
  ]);
  const base = brand.currency.base;
  const locale = brand.currency.locale;
  const money = (cents: number) => formatMoney(Math.round(cents), base, locale);
  const { current, previous } = overview;
  const { compareLabel } = bounds;
  const label = rangeLabel(range, locale);
  const query = rangeQuery(range);
  const returning = current.customers - current.newCustomers;
  const categoryRows = foldTail(
    categories.map((c) => ({
      key: c.categoryId ?? "none",
      label: c.name ?? "No category",
      value: c.salesCents,
    })),
    6,
    (r) => r.value,
    (value, count) => ({ key: "other", label: `Other (${count} categories)`, value }),
  );
  const categoryTotal = categories.reduce((n, c) => n + c.salesCents, 0);
  const rate = conversionRate(current.orders, current.visitors);
  const previousRate = conversionRate(previous.orders, previous.visitors);
  const percent = (v: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(v);
  const bucketLabel = new Intl.DateTimeFormat(
    locale,
    bounds.bucket === "month"
      ? { month: "short", year: "2-digit", timeZone: "UTC" }
      : bounds.bucket === "hour"
        ? { hour: "numeric", minute: "2-digit", timeZone: "UTC" }
        : { month: "short", day: "numeric", timeZone: "UTC" },
  );
  const todos = [
    {
      label: "Orders to fulfil",
      count: todo.toFulfil,
      href: "/admin/orders?status=open",
      show: can(user.role, "orders.read"),
    },
    {
      label: "Awaiting payment",
      count: todo.awaitingPayment,
      href: "/admin/orders?status=PENDING&payment=AWAITING",
      show: can(user.role, "orders.read"),
    },
    {
      label: "Reviews to moderate",
      count: todo.pendingReviews,
      href: "/admin/reviews?status=PENDING",
      show: can(user.role, "reviews.moderate"),
    },
    {
      label: "Running low on stock",
      count: stock.low,
      href: "/admin/inventory?level=low",
      show: true,
    },
    {
      label: "Out of stock",
      count: stock.out,
      href: "/admin/inventory?level=out&sort=product&dir=asc",
      show: true,
    },
    {
      label: "Draft products",
      count: products.draft,
      href: "/admin/products?status=DRAFT",
      show: true,
    },
  ].filter((t) => t.show);

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      {parsed === null && (
        <p role="alert" className="rounded-md border px-3 py-2 text-sm">
          That date range isn&apos;t valid (it must end after it starts and span at most two years).
          Showing the last 30 days.
        </p>
      )}
      <RangePicker range={range} today={now.toISOString().slice(0, 10)}>
        {canExport && (
          <Button asChild variant="ghost" size="sm">
            <a href={`/api/admin/reports/sales${query ? `?${query}` : ""}`} download>
              <DownloadIcon /> Daily sales CSV
            </a>
          </Button>
        )}
      </RangePicker>

      <section aria-label="Key numbers">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Tile
            label="Net sales"
            value={money(current.netCents)}
            delta={change(current.netCents, previous.netCents)}
            compareLabel={compareLabel}
          />
          <Tile
            label="Orders"
            value={current.orders.toLocaleString(locale)}
            delta={change(current.orders, previous.orders)}
            compareLabel={compareLabel}
          />
          <Tile
            label="Average order"
            value={money(current.averageOrderCents)}
            delta={change(current.averageOrderCents, previous.averageOrderCents)}
            compareLabel={compareLabel}
          />
          <Tile
            label="Conversion rate"
            value={rate === null ? "—" : percent(rate)}
            delta={rate === null || previousRate === null ? undefined : change(rate, previousRate)}
            compareLabel={compareLabel}
            note={`${current.visitors.toLocaleString(locale)} visitors`}
          />
          <Tile
            label="Customers"
            value={current.customers.toLocaleString(locale)}
            delta={change(current.customers, previous.customers)}
            compareLabel={compareLabel}
            note={`${current.newCustomers.toLocaleString(locale)} new, ${returning.toLocaleString(locale)} returning`}
          />
          <Tile
            label="New customers"
            value={current.newCustomers.toLocaleString(locale)}
            delta={change(current.newCustomers, previous.newCustomers)}
            compareLabel={compareLabel}
            note={
              current.customers > 0
                ? `${percent(current.newCustomers / current.customers)} of customers`
                : undefined
            }
          />
          <Tile
            label="Refunds"
            value={money(current.refundsIssuedCents)}
            delta={change(current.refundsIssuedCents, previous.refundsIssuedCents)}
            compareLabel={compareLabel}
            note={`${current.refundsIssued.toLocaleString(locale)} issued in this period`}
          />
          {profit && (
            <Tile
              label="Gross profit"
              value={money(profit.profitCents)}
              compareLabel={compareLabel}
              note={
                profit.coverage === null
                  ? "No sales yet"
                  : profit.coverage < 0.999
                    ? `On the ${percent(profit.coverage)} of sales with a known cost`
                    : profit.marginOnCosted === null
                      ? undefined
                      : `${percent(profit.marginOnCosted)} margin, before shipping and fees`
              }
            />
          )}
        </dl>
      </section>

      <Panel
        title="Sales over time"
        description={`${label}, net of refunds, in ${base}. ${bounds.bucket === "hour" ? "Hours" : "Days"} are UTC.`}
      >
        <div className="p-4">
          <SalesChart
            currency={base}
            locale={locale}
            showVisitors={bounds.bucket !== "hour"}
            dateHeading={
              bounds.bucket === "hour" ? "Hour (UTC)" : bounds.bucket === "month" ? "Month" : "Date"
            }
            points={overview.series.map((p) => ({
              bucket: p.bucket.toISOString(),
              label: bucketLabel.format(p.bucket),
              netCents: p.netCents,
              orders: p.orders,
              visitors: p.visitors,
            }))}
          />
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel
          title="Top products"
          description={label}
          actions={canExport && <CsvLink report="products" query={query} />}
        >
          {top.length === 0 ? (
            <EmptyState title="No sales yet" description="Best sellers show up here." />
          ) : (
            <ol className="divide-y text-sm">
              {top.map((p, i) => (
                <li key={p.productId ?? p.title} className="flex items-center gap-3 px-4 py-2">
                  <span className="w-4 text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    {p.productId ? (
                      <Link
                        href={`/admin/products/${p.productId}`}
                        className="block truncate hover:underline"
                      >
                        {p.title}
                      </Link>
                    ) : (
                      p.title
                    )}
                    <span className="block text-xs text-muted-foreground">{p.units} sold</span>
                  </span>
                  <span className="tabular-nums">{money(p.salesCents)}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel
          title="Sales by category"
          description={`${label}. Subcategories count toward their top-level category.`}
          actions={canExport && <CsvLink report="categories" query={query} />}
        >
          {categoryRows.length === 0 ? (
            <EmptyState title="No sales yet" description="Sales per category show up here." />
          ) : (
            <BarList
              label="Sales by category"
              rows={categoryRows.map((r) => ({
                ...r,
                note: categoryTotal > 0 ? percent(r.value / categoryTotal) : undefined,
              }))}
              format={money}
            />
          )}
        </Panel>

        {showCustomers && (
          <Panel
            title="Top customers"
            description={label}
            actions={
              canExport &&
              can(user.role, "customers.export") && <CsvLink report="customers" query={query} />
            }
          >
            {customers.length === 0 ? (
              <EmptyState title="No sales yet" description="Your best customers show up here." />
            ) : (
              <ol className="divide-y text-sm">
                {customers.map((c, i) => (
                  <li key={c.userId ?? c.email} className="flex items-center gap-3 px-4 py-2">
                    <span className="w-4 text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      {c.userId ? (
                        <Link
                          href={`/admin/customers/${c.userId}`}
                          className="block truncate hover:underline"
                        >
                          {c.name ?? c.email}
                        </Link>
                      ) : (
                        <span className="block truncate">{c.email}</span>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {c.orders} order{c.orders === 1 ? "" : "s"}
                        {c.userId ? "" : " · guest"}
                      </span>
                    </span>
                    <span className="tabular-nums">{money(c.spentCents)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        )}

        <Panel title="To do">
          <ul className="divide-y text-sm">
            {todos.map((t) => (
              <li key={t.label}>
                <Link
                  href={t.href}
                  className="flex items-center justify-between px-4 py-2 hover:bg-muted/50"
                >
                  {t.label}
                  <span
                    className={cn(
                      "tabular-nums",
                      t.count > 0 ? "font-semibold" : "text-muted-foreground",
                    )}
                  >
                    {t.count.toLocaleString(locale)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>

        {can(user.role, "orders.read") && (
          <Panel
            title="Recent orders"
            actions={
              <Link href="/admin/orders" className="text-sm underline-offset-2 hover:underline">
                View all
              </Link>
            }
          >
            {recent.length === 0 ? (
              <EmptyState title="No orders yet" description="New orders show up here." />
            ) : (
              <ul className="divide-y text-sm">
                {recent.map((o) => (
                  <li key={o.number} className="flex items-center gap-2 px-4 py-2">
                    <span className="min-w-0 flex-1">
                      <Link
                        href={`/admin/orders/${o.number}`}
                        className="font-medium hover:underline"
                      >
                        {formatOrderNumber(o.number, prefix)}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">
                        {o.customer?.name ?? o.email}
                      </span>
                    </span>
                    <ToneBadge tone={ORDER_STATUS_TONE[o.status]}>
                      {ORDER_STATUS_LABEL[o.status]}
                    </ToneBadge>
                    <span className="w-20 text-right tabular-nums">
                      {formatMoney(o.totalCents, o.currency, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}

async function Header({ searchParams }: PageProps<"/admin">) {
  const user = await requirePermission("dashboard.view", "/admin");
  const { welcome } = await searchParams;
  return (
    <AdminPageHeader
      title="Dashboard"
      description={
        welcome
          ? `Welcome to the team, ${user.name ?? user.email}!`
          : `Signed in as ${user.email} (${user.role.toLowerCase()}).`
      }
      actions={
        can(user.role, "products.write") && (
          <Button asChild>
            <Link href="/admin/products/new">
              <PlusIcon /> Add product
            </Link>
          </Button>
        )
      }
    />
  );
}

export default function AdminHome(props: PageProps<"/admin">) {
  return (
    <>
      <Suspense fallback={<Skeleton className="mb-6 h-12 w-64" />}>
        <Header {...props} />
      </Suspense>
      <Suspense fallback={null}>
        <OnboardingChecklist />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <Dashboard {...props} />
      </Suspense>
    </>
  );
}

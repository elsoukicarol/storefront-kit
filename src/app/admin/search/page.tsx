import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageHeader, Panel, ToneBadge } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/money/money";
import { parseOrderQuery } from "@/lib/orders/admin-filters";
import { formatOrderNumber } from "@/lib/orders/format";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE } from "@/lib/orders/workflow";
import { can } from "@/lib/permissions/permissions";
import { requirePermission } from "@/server/auth/session";
import { db } from "@/server/db";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Search" };

const LIMIT = 8;

/** One box for everything: an order number, an email, a name, a product or SKU. */
async function Results({ searchParams }: PageProps<"/admin/search">) {
  const user = await requirePermission("admin.access", "/admin/search");
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 100) ?? "";
  if (q.length < 2) {
    return <p className="text-sm text-muted-foreground">Type at least two characters to search.</p>;
  }
  const [brand, prefix] = await Promise.all([getBrand(), getOrderNumberPrefix()]);
  const query = parseOrderQuery(q, prefix);
  const text = { contains: q, mode: "insensitive" as const };

  const [orders, customers, products] = await Promise.all([
    can(user.role, "orders.read")
      ? db.order.findMany({
          where: {
            status: { not: "DRAFT" },
            ...(query.number !== null
              ? { number: query.number }
              : { OR: [{ email: text }, { customer: { name: text } }] }),
          },
          orderBy: { createdAt: "desc" },
          take: LIMIT,
          select: {
            number: true,
            email: true,
            status: true,
            totalCents: true,
            currency: true,
            createdAt: true,
          },
        })
      : [],
    can(user.role, "customers.read") && query.number === null
      ? db.user.findMany({
          where: { role: "CUSTOMER", OR: [{ email: text }, { name: text }, { phone: text }] },
          orderBy: { createdAt: "desc" },
          take: LIMIT,
          select: { id: true, name: true, email: true },
        })
      : [],
    can(user.role, "products.read")
      ? db.product.findMany({
          where: {
            OR: [
              { title: text },
              { variants: { some: { sku: text } } },
              { tags: { has: q.toLowerCase() } },
            ],
          },
          orderBy: { updatedAt: "desc" },
          take: LIMIT,
          select: { id: true, title: true, status: true },
        })
      : [],
  ]);
  const locale = brand.currency.locale;
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const nothing = orders.length + customers.length + products.length === 0;

  if (nothing) {
    return <p className="text-sm text-muted-foreground">Nothing matches “{q}”.</p>;
  }
  const more = (href: string, count: number) =>
    count === LIMIT && (
      <Link href={href} className="text-sm underline">
        See all
      </Link>
    );

  return (
    <div className="grid gap-6">
      {orders.length > 0 && (
        <Panel
          title="Orders"
          actions={more(`/admin/orders?q=${encodeURIComponent(q)}`, orders.length)}
        >
          <ul className="divide-y">
            {orders.map((o) => (
              <li key={o.number}>
                <Link
                  href={`/admin/orders/${o.number}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm hover:bg-muted/50"
                >
                  <span className="font-medium">{formatOrderNumber(o.number, prefix)}</span>
                  <span className="min-w-0 flex-1 truncate">{o.email}</span>
                  <span className="text-muted-foreground">{day.format(o.createdAt)}</span>
                  <ToneBadge tone={ORDER_STATUS_TONE[o.status]}>
                    {ORDER_STATUS_LABEL[o.status]}
                  </ToneBadge>
                  <span className="tabular-nums">
                    {formatMoney(o.totalCents, o.currency, locale)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {customers.length > 0 && (
        <Panel
          title="Customers"
          actions={more(`/admin/customers?q=${encodeURIComponent(q)}`, customers.length)}
        >
          <ul className="divide-y">
            {customers.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/admin/customers/${c.id}`}
                  className="block px-4 py-2.5 text-sm hover:bg-muted/50"
                >
                  <span className="font-medium">{c.name ?? c.email}</span>
                  {c.name && <span className="ml-2 text-muted-foreground">{c.email}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {products.length > 0 && (
        <Panel
          title="Products"
          actions={more(`/admin/products?q=${encodeURIComponent(q)}`, products.length)}
        >
          <ul className="divide-y">
            {products.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/admin/products/${p.id}`}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/50"
                >
                  <span className="flex-1 font-medium">{p.title}</span>
                  {p.status !== "ACTIVE" && (
                    <ToneBadge tone="muted">{p.status.toLowerCase()}</ToneBadge>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

export default function SearchPage(props: PageProps<"/admin/search">) {
  return (
    <>
      <AdminPageHeader title="Search" />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Results {...props} />
      </Suspense>
    </>
  );
}

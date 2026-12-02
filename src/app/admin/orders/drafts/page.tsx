import { FilePenLineIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageHeader, EmptyState, Panel, TablePagination } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_PAGE_SIZE, parseTableParams } from "@/lib/admin/table-params";
import { formatMoney } from "@/lib/money/money";
import { formatOrderNumber } from "@/lib/orders/format";
import { requirePermission } from "@/server/auth/session";
import { db } from "@/server/db";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Draft orders" };

const PATH = "/admin/orders/drafts";

async function Drafts({ searchParams }: PageProps<"/admin/orders/drafts">) {
  await requirePermission("orders.create", PATH);
  const params = parseTableParams(await searchParams, { sorts: ["date"], defaultSort: "date" });
  const where = { status: "DRAFT" as const };
  const [rows, total, brand, prefix] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (params.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        number: true,
        email: true,
        totalCents: true,
        currency: true,
        updatedAt: true,
        _count: { select: { items: true } },
      },
    }),
    db.order.count({ where }),
    getBrand(),
    getOrderNumberPrefix(),
  ]);
  const locale = brand.currency.locale;
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <AdminPageHeader
        title="Draft orders"
        description="Orders you're putting together for customers. They become real orders once paid."
        actions={
          <Button asChild>
            <Link href="/admin/orders/new">
              <PlusIcon /> Create order
            </Link>
          </Button>
        }
      />
      <Panel>
        {rows.length === 0 ? (
          <EmptyState
            icon={<FilePenLineIcon />}
            title="No drafts"
            description="Create an order for a sale made by phone, email or social media, then send the customer a payment link."
          />
        ) : (
          <ul className="divide-y">
            {rows.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/admin/orders/${d.number}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-muted/50"
                >
                  <span className="font-medium">{formatOrderNumber(d.number, prefix)}</span>
                  <span className="min-w-0 flex-1 truncate">{d.email}</span>
                  <span className="text-muted-foreground">
                    {d._count.items} item{d._count.items === 1 ? "" : "s"} · edited{" "}
                    {dateFormat.format(d.updatedAt)}
                  </span>
                  <span className="w-24 text-right tabular-nums">
                    {formatMoney(d.totalCents, d.currency, locale)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <TablePagination path={PATH} params={params} total={total} />
      </Panel>
    </>
  );
}

export default function DraftsPage(props: PageProps<"/admin/orders/drafts">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Drafts {...props} />
    </Suspense>
  );
}

import { PlusIcon, TicketPercentIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  AdminPageHeader,
  EmptyState,
  Panel,
  SortHeader,
  TablePagination,
  ToneBadge,
} from "@/components/admin/page";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { parseTableParams } from "@/lib/admin/table-params";
import {
  DISCOUNT_STATUS_LABEL,
  DISCOUNT_STATUS_TONE,
  DISCOUNT_STATUSES,
  describeDiscount,
  discountStatus,
} from "@/lib/marketing/discounts";
import { formatMoney } from "@/lib/money/money";
import {
  DISCOUNT_FILTERS,
  DISCOUNT_SORTS,
  listDiscounts,
} from "@/server/admin/marketing/discounts";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Discounts" };

const PATH = "/admin/discounts";

async function Discounts({ searchParams }: PageProps<"/admin/discounts">) {
  await requirePermission("marketing.manage", PATH);
  const params = parseTableParams(await searchParams, {
    sorts: DISCOUNT_SORTS,
    defaultSort: "created",
    filters: DISCOUNT_FILTERS,
  });
  const [{ rows, total, now }, brand] = await Promise.all([listDiscounts(params), getBrand()]);
  const money = { currency: brand.currency.base, locale: brand.currency.locale };
  const date = new Intl.DateTimeFormat(money.locale, { dateStyle: "medium" });

  return (
    <Panel>
      <TableToolbar
        placeholder="Search by code or name"
        filters={[
          {
            name: "status",
            label: "Status",
            options: DISCOUNT_STATUSES.map((s) => ({ value: s, label: DISCOUNT_STATUS_LABEL[s] })),
          },
          {
            name: "method",
            label: "Method",
            options: [
              { value: "CODE", label: "Code" },
              { value: "AUTOMATIC", label: "Automatic" },
            ],
          },
        ]}
      />
      {rows.length === 0 ? (
        total === 0 && !params.q && Object.keys(params.filters).length === 0 ? (
          <EmptyState
            icon={<TicketPercentIcon />}
            title="No discounts yet"
            description="Create a code to share with customers, or an automatic discount for a sale."
          />
        ) : (
          <EmptyState title="No discounts match" description="Try a different search or filter." />
        )
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-2 font-medium">
                  <SortHeader label="Discount" sort="title" path={PATH} params={params} />
                </th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                  <SortHeader label="Used" sort="used" path={PATH} params={params} />
                </th>
                <th className="hidden px-3 py-2 text-right font-medium md:table-cell">
                  Discounted
                </th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">
                  <SortHeader label="Ends" sort="ends" path={PATH} params={params} />
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const status = discountStatus(d, now);
                return (
                  <tr key={d.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="px-3 py-2">
                      <Link href={`${PATH}/${d.id}`} className="font-medium hover:underline">
                        {d.code ? <span className="font-mono">{d.code}</span> : d.title}
                      </Link>
                      {d.code && (
                        <span className="ml-2 text-xs text-muted-foreground">{d.title}</span>
                      )}
                      <div className="text-xs text-muted-foreground">
                        {d.method === "AUTOMATIC" ? "Automatic · " : ""}
                        {describeDiscount(
                          {
                            ...d,
                            productCount: d._count.products,
                            collectionCount: d._count.collections,
                          },
                          money,
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <ToneBadge tone={DISCOUNT_STATUS_TONE[status]}>
                        {DISCOUNT_STATUS_LABEL[status]}
                      </ToneBadge>
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">
                      {d.usageCount}
                      {d.usageLimit !== null && (
                        <span className="text-muted-foreground"> / {d.usageLimit}</span>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums md:table-cell">
                      {formatMoney(d.sales.discountedCents, money.currency, money.locale)}
                    </td>
                    <td className="hidden px-3 py-2 whitespace-nowrap text-muted-foreground lg:table-cell">
                      {d.endsAt ? date.format(d.endsAt) : "No end date"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <TablePagination path={PATH} params={params} total={total} />
    </Panel>
  );
}

export default function DiscountsPage(props: PageProps<"/admin/discounts">) {
  return (
    <>
      <AdminPageHeader
        title="Discounts"
        description="Codes customers type at checkout, and automatic discounts for sales."
        actions={
          <Button asChild>
            <Link href="/admin/discounts/new">
              <PlusIcon /> Create discount
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Discounts {...props} />
      </Suspense>
    </>
  );
}

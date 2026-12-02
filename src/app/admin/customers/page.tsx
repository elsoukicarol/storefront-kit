import { ContactIcon, DownloadIcon } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { parseTableParams } from "@/lib/admin/table-params";
import { formatMoney } from "@/lib/money/money";
import { can } from "@/lib/permissions/permissions";
import {
  CUSTOMER_FILTERS,
  CUSTOMER_SORTS,
  customerTags,
  listCustomers,
} from "@/server/admin/customers/queries";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Customers" };

const PATH = "/admin/customers";

async function Customers({ searchParams }: PageProps<"/admin/customers">) {
  const user = await requirePermission("customers.read", PATH);
  const raw = await searchParams;
  const params = parseTableParams(raw, {
    sorts: CUSTOMER_SORTS,
    defaultSort: "joined",
    filters: CUSTOMER_FILTERS,
  });
  const [{ rows, total }, tags, brand] = await Promise.all([
    listCustomers(params),
    customerTags(),
    getBrand(),
  ]);
  const locale = brand.currency.locale;
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const query = new URLSearchParams(
    Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string"),
  );
  const exportHref = (audience: "marketing" | "all") => {
    const q = new URLSearchParams(query);
    q.set("audience", audience);
    return `/api/admin/customers/export?${q.toString()}`;
  };

  return (
    <>
      <AdminPageHeader
        title="Customers"
        description="People with an account in your store."
        actions={
          can(user.role, "customers.export") && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <DownloadIcon /> Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuItem asChild>
                  <a href={exportHref("marketing")} download className="grid gap-0.5">
                    <span>Marketing list</span>
                    <span className="text-xs text-muted-foreground">
                      Only customers who agreed to receive marketing.
                    </span>
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={exportHref("all")} download className="grid gap-0.5">
                    <span>All customers</span>
                    <span className="text-xs text-muted-foreground">
                      For your records. Includes each person&apos;s marketing consent; don&apos;t
                      email those who said no.
                    </span>
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />
      <Panel>
        <TableToolbar
          placeholder="Search by name, email or phone"
          filters={[
            {
              name: "status",
              label: "Account",
              options: [
                { value: "active", label: "Active" },
                { value: "disabled", label: "Disabled" },
              ],
            },
            {
              name: "consent",
              label: "Marketing",
              options: [
                { value: "yes", label: "Accepts marketing" },
                { value: "no", label: "No marketing" },
              ],
            },
            ...(tags.length
              ? [{ name: "tag", label: "Tag", options: tags.map((t) => ({ value: t, label: t })) }]
              : []),
          ]}
        />
        {rows.length === 0 ? (
          <EmptyState
            icon={<ContactIcon />}
            title={
              params.q || Object.keys(params.filters).length
                ? "No customers match"
                : "No customers yet"
            }
            description={
              params.q || Object.keys(params.filters).length
                ? "Try a different search or clear the filters."
                : "Customers appear here when they create an account."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">
                    <SortHeader label="Customer" sort="name" path={PATH} params={params} />
                  </th>
                  <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                    <SortHeader label="Orders" sort="orders" path={PATH} params={params} />
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    <SortHeader label="Spent" sort="spent" path={PATH} params={params} />
                  </th>
                  <th className="hidden px-3 py-2 font-medium md:table-cell">
                    <SortHeader label="Last order" sort="lastOrder" path={PATH} params={params} />
                  </th>
                  <th className="hidden px-3 py-2 font-medium lg:table-cell">
                    <SortHeader label="Joined" sort="joined" path={PATH} params={params} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="max-w-72 px-3 py-2">
                      <Link href={`${PATH}/${c.id}`} className="font-medium hover:underline">
                        {c.name ?? c.email}
                      </Link>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {c.name && <span className="truncate">{c.email}</span>}
                        {!c.isActive && <ToneBadge tone="danger">Disabled</ToneBadge>}
                        {c.marketingConsent && <ToneBadge tone="muted">Marketing</ToneBadge>}
                        {c.tags.map((t) => (
                          <ToneBadge key={t} tone="default">
                            {t}
                          </ToneBadge>
                        ))}
                      </div>
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">
                      {c.orderCount}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {formatMoney(c.totalSpentCents, brand.currency.base, locale)}
                    </td>
                    <td className="hidden px-3 py-2 text-muted-foreground md:table-cell">
                      {c.lastOrderAt ? day.format(c.lastOrderAt) : "—"}
                    </td>
                    <td className="hidden px-3 py-2 text-muted-foreground lg:table-cell">
                      {day.format(c.createdAt)}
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

export default function CustomersPage(props: PageProps<"/admin/customers">) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <Customers {...props} />
    </Suspense>
  );
}

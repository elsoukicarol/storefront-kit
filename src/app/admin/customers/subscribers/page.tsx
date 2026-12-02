import { DownloadIcon, MailIcon } from "lucide-react";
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
import { can } from "@/lib/permissions/permissions";
import {
  listSubscribers,
  SUBSCRIBER_FILTERS,
  SUBSCRIBER_SORTS,
} from "@/server/admin/customers/queries";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Newsletter subscribers" };

const PATH = "/admin/customers/subscribers";

async function Subscribers({ searchParams }: PageProps<"/admin/customers/subscribers">) {
  const user = await requirePermission("customers.read", PATH);
  const params = parseTableParams(await searchParams, {
    sorts: SUBSCRIBER_SORTS,
    defaultSort: "subscribed",
    filters: SUBSCRIBER_FILTERS,
  });
  const [{ rows, total, active }, brand] = await Promise.all([listSubscribers(params), getBrand()]);
  const day = new Intl.DateTimeFormat(brand.currency.locale, { dateStyle: "medium" });

  return (
    <>
      <AdminPageHeader
        title="Newsletter subscribers"
        description={`${active.toLocaleString()} subscribed. People sign up in the store footer and can unsubscribe from any newsletter.`}
        actions={
          can(user.role, "customers.export") && (
            <Button asChild variant="outline">
              <a
                href={`/api/admin/subscribers/export${params.q ? `?q=${encodeURIComponent(params.q)}` : ""}`}
                download
              >
                <DownloadIcon /> Export subscribed
              </a>
            </Button>
          )
        }
      />
      <Panel>
        <TableToolbar
          placeholder="Search by email"
          filters={[
            {
              name: "status",
              label: "Status",
              options: [
                { value: "subscribed", label: "Subscribed" },
                { value: "unsubscribed", label: "Unsubscribed" },
              ],
            },
          ]}
        />
        {rows.length === 0 ? (
          <EmptyState
            icon={<MailIcon />}
            title={
              params.q || params.filters.status ? "No subscribers match" : "No subscribers yet"
            }
            description="Shoppers join from the newsletter form in your store's footer."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">
                    <SortHeader label="Email" sort="email" path={PATH} params={params} />
                  </th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Source</th>
                  <th className="px-3 py-2 font-medium">
                    <SortHeader label="Subscribed" sort="subscribed" path={PATH} params={params} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b last:border-0">
                    <td className="max-w-72 truncate px-3 py-2">
                      {s.userId && can(user.role, "customers.read") ? (
                        <Link href={`/admin/customers/${s.userId}`} className="hover:underline">
                          {s.email}
                        </Link>
                      ) : (
                        s.email
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {s.unsubscribedAt ? (
                        <ToneBadge tone="muted">
                          Unsubscribed {day.format(s.unsubscribedAt)}
                        </ToneBadge>
                      ) : (
                        <ToneBadge tone="success">Subscribed</ToneBadge>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 text-muted-foreground sm:table-cell">
                      {s.source}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                      {day.format(s.subscribedAt)}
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

export default function SubscribersPage(props: PageProps<"/admin/customers/subscribers">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Subscribers {...props} />
    </Suspense>
  );
}

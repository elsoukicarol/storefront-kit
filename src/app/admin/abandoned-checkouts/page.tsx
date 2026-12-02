import { ShoppingCartIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  ReminderSettingsForm,
  SendReminderButton,
} from "@/components/admin/marketing/abandoned-controls";
import {
  AdminPageHeader,
  EmptyState,
  Panel,
  SortHeader,
  TablePagination,
  ToneBadge,
} from "@/components/admin/page";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { Skeleton } from "@/components/ui/skeleton";
import { parseTableParams } from "@/lib/admin/table-params";
import { formatMoney } from "@/lib/money/money";
import { formatOrderNumber } from "@/lib/orders/format";
import {
  ABANDONED_FILTERS,
  ABANDONED_SORTS,
  abandonedStats,
  getReminderSettings,
  listAbandonedCheckouts,
} from "@/server/admin/marketing/abandoned";
import { requirePermission } from "@/server/auth/session";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Abandoned checkouts" };

const PATH = "/admin/abandoned-checkouts";

async function Abandoned({ searchParams }: PageProps<"/admin/abandoned-checkouts">) {
  await requirePermission("marketing.manage", PATH);
  const params = parseTableParams(await searchParams, {
    sorts: ABANDONED_SORTS,
    defaultSort: "date",
    filters: ABANDONED_FILTERS,
  });
  const [{ rows, total }, stats, settings, brand, prefix] = await Promise.all([
    listAbandonedCheckouts(params),
    abandonedStats(),
    getReminderSettings(),
    getBrand(),
    getOrderNumberPrefix(),
  ]);
  const locale = brand.currency.locale;
  const base = brand.currency.base;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const tiles = [
    { label: "Abandoned", value: stats.abandoned.toLocaleString(locale) },
    { label: "Reminders sent", value: stats.reminded.toLocaleString(locale) },
    { label: "Recovered orders", value: stats.recovered.toLocaleString(locale) },
    { label: "Recovered sales", value: formatMoney(stats.revenue, base, locale) },
  ];

  return (
    <div className="grid grid-cols-1 gap-6">
      <section aria-label="Last 30 days">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Last 30 days</h2>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-lg border bg-background p-4">
              <dt className="text-sm text-muted-foreground">{t.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{t.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Panel title="Reminder email">
        <ReminderSettingsForm enabled={settings.enabled} delayHours={settings.delayHours} />
      </Panel>

      <Panel title="Checkouts">
        <TableToolbar
          placeholder="Search by email"
          filters={[
            {
              name: "status",
              label: "Status",
              options: [
                { value: "open", label: "Not contacted" },
                { value: "reminded", label: "Reminder sent" },
                { value: "recovered", label: "Recovered" },
              ],
            },
          ]}
        />
        {rows.length === 0 ? (
          <EmptyState
            icon={<ShoppingCartIcon />}
            title={
              total === 0 && !params.q && !params.filters.status
                ? "No abandoned checkouts"
                : "Nothing matches"
            }
            description="A checkout shows up here when a shopper enters their email and leaves for an hour or more without ordering."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">
                    <SortHeader label="Shopper" sort="email" path={PATH} params={params} />
                  </th>
                  <th className="hidden px-3 py-2 font-medium md:table-cell">Cart</th>
                  <th className="px-3 py-2 text-right font-medium">Value</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">
                    <SortHeader label="Last activity" sort="date" path={PATH} params={params} />
                  </th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b align-top last:border-0">
                    <td className="px-3 py-2">
                      {c.user ? (
                        <Link
                          href={`/admin/customers/${c.user.id}`}
                          className="font-medium hover:underline"
                        >
                          {c.email}
                        </Link>
                      ) : (
                        <span className="font-medium">{c.email}</span>
                      )}
                      <div className="text-xs text-muted-foreground">
                        {c.user ? (c.user.name ?? "Customer") : "Guest"}
                      </div>
                    </td>
                    <td className="hidden max-w-72 px-3 py-2 md:table-cell">
                      <ul className="text-xs text-muted-foreground">
                        {c.items.slice(0, 3).map((i, n) => (
                          <li key={n} className="truncate">
                            {i.quantity} × {i.variant.product.title}
                            {i.variant.isDefault ? "" : ` (${i.variant.title})`}
                          </li>
                        ))}
                        {c.items.length > 3 && <li>and {c.items.length - 3} more</li>}
                      </ul>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {c.items.length ? formatMoney(c.valueCents, base, locale) : "—"}
                    </td>
                    <td className="hidden px-3 py-2 whitespace-nowrap text-muted-foreground sm:table-cell">
                      {date.format(c.updatedAt)}
                    </td>
                    <td className="px-3 py-2">
                      {c.order ? (
                        <div className="grid justify-items-start gap-1">
                          <ToneBadge tone="success">Recovered</ToneBadge>
                          <Link
                            href={`/admin/orders/${c.order.number}`}
                            className="text-xs hover:underline"
                          >
                            {formatOrderNumber(c.order.number, prefix)} ·{" "}
                            {formatMoney(c.order.totalCents, c.order.currency, locale)}
                          </Link>
                        </div>
                      ) : c.abandonedEmailSentAt ? (
                        <div className="grid justify-items-start gap-1">
                          <ToneBadge tone="default">Reminder sent</ToneBadge>
                          <span className="text-xs text-muted-foreground">
                            {date.format(c.abandonedEmailSentAt)}
                          </span>
                        </div>
                      ) : (
                        <SendReminderButton cartId={c.id} email={c.email!} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination path={PATH} params={params} total={total} />
      </Panel>
    </div>
  );
}

export default function AbandonedCheckoutsPage(props: PageProps<"/admin/abandoned-checkouts">) {
  return (
    <>
      <AdminPageHeader
        title="Abandoned checkouts"
        description="Shoppers who entered their email at checkout but didn't order."
      />
      <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
        <Abandoned {...props} />
      </Suspense>
    </>
  );
}

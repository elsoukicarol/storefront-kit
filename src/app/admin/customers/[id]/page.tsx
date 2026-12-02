import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import {
  CustomerAccountToggle,
  CustomerNotes,
  CustomerTags,
} from "@/components/admin/customers/customer-controls";
import { AdminPageHeader, Panel, ToneBadge } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { addressLines } from "@/lib/orders/format";
import { formatMoney } from "@/lib/money/money";
import { formatOrderNumber } from "@/lib/orders/format";
import {
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_TONE,
} from "@/lib/orders/workflow";
import { can } from "@/lib/permissions/permissions";
import { customerTags, getCustomer } from "@/server/admin/customers/queries";
import { requirePermission } from "@/server/auth/session";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Customer" };

async function Customer({ params }: PageProps<"/admin/customers/[id]">) {
  const { id } = await params;
  const user = await requirePermission("customers.read", `/admin/customers/${id}`);
  const [customer, tags, brand, prefix] = await Promise.all([
    getCustomer(id),
    customerTags(),
    getBrand(),
    getOrderNumberPrefix(),
  ]);
  if (!customer) notFound();
  const locale = brand.currency.locale;
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const canWrite = can(user.role, "customers.write");
  const isCustomer = customer.role === "CUSTOMER";

  return (
    <>
      <AdminPageHeader
        title={customer.name ?? customer.email}
        back={{ href: "/admin/customers", label: "Customers" }}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>Customer since {day.format(customer.createdAt)}</span>
            {!customer.isActive && <ToneBadge tone="danger">Account disabled</ToneBadge>}
            {!isCustomer && (
              <ToneBadge tone="default">Staff ({customer.role.toLowerCase()})</ToneBadge>
            )}
          </span>
        }
        actions={
          <>
            {can(user.role, "orders.read") && customer.stats.orderCount > 0 && (
              <Button asChild variant="outline">
                <Link href={`/admin/orders?customer=${customer.id}`}>All orders</Link>
              </Button>
            )}
            {can(user.role, "customers.disable") && isCustomer && (
              <CustomerAccountToggle
                customerId={customer.id}
                email={customer.email}
                active={customer.isActive}
              />
            )}
          </>
        }
      />
      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ["Orders", customer.stats.orderCount.toLocaleString(locale)],
          ["Total spent", formatMoney(customer.stats.totalSpentCents, brand.currency.base, locale)],
          ["Last order", customer.stats.lastOrderAt ? day.format(customer.stats.lastOrderAt) : "—"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border px-4 py-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-6 self-start">
          <Panel title="Orders">
            {customer.orders.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">No orders yet.</p>
            ) : (
              <ul className="divide-y">
                {customer.orders.map((o) => (
                  <li key={o.id}>
                    <Link
                      href={`/admin/orders/${o.number}`}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm hover:bg-muted/50"
                    >
                      <span className="font-medium">{formatOrderNumber(o.number, prefix)}</span>
                      <span className="text-muted-foreground">{day.format(o.createdAt)}</span>
                      <ToneBadge tone={ORDER_STATUS_TONE[o.status]}>
                        {ORDER_STATUS_LABEL[o.status]}
                      </ToneBadge>
                      <ToneBadge tone={PAYMENT_STATUS_TONE[o.paymentStatus]}>
                        {PAYMENT_STATUS_LABEL[o.paymentStatus]}
                      </ToneBadge>
                      <span className="ml-auto tabular-nums">
                        {formatMoney(o.totalCents, o.currency, locale)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Notes" description="Only staff can see these.">
            <div className="p-4">
              <CustomerNotes
                customerId={customer.id}
                canWrite={canWrite}
                canDeleteAny={user.role !== "STAFF"}
                notes={customer.notesAbout.map((n) => ({
                  id: n.id,
                  body: n.body,
                  when: dateTime.format(n.createdAt),
                  author: n.author ? (n.author.name ?? n.author.email) : "Deleted user",
                  authorIsMe: n.author?.email === user.email,
                }))}
              />
            </div>
          </Panel>
        </div>
        <div className="grid gap-6 self-start">
          <Panel title="Contact">
            <div className="grid gap-1 px-4 py-3 text-sm">
              <a href={`mailto:${customer.email}`} className="break-all hover:underline">
                {customer.email}
              </a>
              {customer.phone && <p>{customer.phone}</p>}
              <p className="text-muted-foreground">
                {customer.emailVerified ? "Email verified" : "Email not verified"}
                {customer.lastLoginAt
                  ? ` · last signed in ${day.format(customer.lastLoginAt)}`
                  : ""}
              </p>
            </div>
          </Panel>
          <Panel title="Marketing">
            <div className="grid gap-1 px-4 py-3 text-sm">
              <p>
                {customer.marketingConsent
                  ? `Agreed to marketing${customer.marketingConsentAt ? ` on ${day.format(customer.marketingConsentAt)}` : ""}.`
                  : "Hasn't agreed to marketing emails."}
              </p>
              {customer.subscriber && (
                <p className="text-muted-foreground">
                  {customer.subscriber.unsubscribedAt
                    ? `Unsubscribed from the newsletter on ${day.format(customer.subscriber.unsubscribedAt)}.`
                    : `Newsletter subscriber since ${day.format(customer.subscriber.subscribedAt)}.`}
                </p>
              )}
            </div>
          </Panel>
          <Panel title="Tags">
            <div className="px-4 py-3">
              <CustomerTags
                customerId={customer.id}
                tags={customer.tags}
                suggestions={tags}
                editable={canWrite}
              />
            </div>
          </Panel>
          <Panel title="Addresses">
            {customer.addresses.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">No saved addresses.</p>
            ) : (
              <ul className="divide-y text-sm">
                {customer.addresses.map((a) => (
                  <li key={a.id} className="px-4 py-3">
                    {(a.isDefaultShipping || a.isDefaultBilling) && (
                      <p className="mb-1 text-xs text-muted-foreground">
                        Default{" "}
                        {[a.isDefaultShipping && "shipping", a.isDefaultBilling && "billing"]
                          .filter(Boolean)
                          .join(" & ")}
                      </p>
                    )}
                    {addressLines(a, locale).map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

export default function CustomerPage(props: PageProps<"/admin/customers/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <Customer {...props} />
    </Suspense>
  );
}

import Link from "next/link";
import { Suspense } from "react";

import { FormMessage } from "@/components/forms/form-fields";
import { AccountPageHeader, AccountSkeleton } from "@/components/storefront/account/account-page";
import { AddressLines } from "@/components/storefront/account/address-card";
import { OrderStatusBadge } from "@/components/storefront/account/order-status-badge";
import { ResendVerificationButton } from "@/components/storefront/account/resend-verification";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money/money";
import { getAddresses, getOrders } from "@/server/account/queries";
import { requireUser } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

async function Overview({ searchParams }: PageProps<"/account">) {
  const [user, params, brand] = await Promise.all([
    requireUser("/account"),
    searchParams,
    getBrand(),
  ]);
  const [{ orders, total }, addresses] = await Promise.all([
    getOrders(user, 1),
    getAddresses(user),
  ]);
  const locale = brand.currency.locale;
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const defaultAddress = addresses.find((a) => a.isDefaultShipping) ?? addresses[0];
  const firstName = user.name?.split(" ")[0];

  return (
    <>
      <AccountPageHeader
        title={firstName ? `Hi, ${firstName}` : "My account"}
        description={user.email}
      />
      <div className="mb-8 grid gap-3 empty:hidden">
        {params.welcome === "1" && (
          <FormMessage ok message={`Welcome to ${brand.name}! Your account is ready.`} />
        )}
        {params.verified === "1" && <FormMessage ok message="Thanks! Your email is confirmed." />}
        {params.verified === "0" && (
          <FormMessage message="That confirmation link has expired or was already used." />
        )}
        {!user.emailVerified && params.verified !== "1" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm">
            <p>
              Please confirm your email address. We sent a link to{" "}
              <span className="font-medium">{user.email}</span>.
            </p>
            <ResendVerificationButton />
          </div>
        )}
      </div>

      <section aria-labelledby="recent-orders" className="mb-10">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="recent-orders" className="text-lg font-semibold">
            Recent orders
          </h2>
          {total > 3 && (
            <Link href="/account/orders" className="text-sm underline underline-offset-4">
              View all {total}
            </Link>
          )}
        </div>
        {orders.length === 0 ? (
          <div className="rounded-lg border p-6 text-sm text-muted-foreground">
            You haven&apos;t placed any orders yet.{" "}
            <Link href="/collections/all" className="text-foreground underline underline-offset-4">
              Start shopping
            </Link>
          </div>
        ) : (
          <ul className="divide-y rounded-lg border">
            {orders.slice(0, 3).map((order) => (
              <li key={order.id}>
                <Link
                  href={`/account/orders/${order.number}`}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-muted/50"
                >
                  <span>
                    <span className="font-medium">Order #{order.number}</span>
                    <span className="block text-sm text-muted-foreground">
                      {dateFormat.format(order.placedAt ?? order.createdAt)} · {order._count.items}{" "}
                      item{order._count.items === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <OrderStatusBadge status={order.status} paymentStatus={order.paymentStatus} />
                    <span className="font-medium tabular-nums">
                      {formatMoney(order.totalCents, order.currency, locale)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="default-address">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="default-address" className="text-lg font-semibold">
            Default shipping address
          </h2>
          <Link href="/account/addresses" className="text-sm underline underline-offset-4">
            Manage addresses
          </Link>
        </div>
        <div className="rounded-lg border p-4">
          {defaultAddress ? (
            <AddressLines address={defaultAddress} locale={locale} />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
              No saved addresses yet.
              <Button asChild variant="outline" size="sm">
                <Link href="/account/addresses?new=1">Add an address</Link>
              </Button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

export default function AccountPage(props: PageProps<"/account">) {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <Overview {...props} />
    </Suspense>
  );
}

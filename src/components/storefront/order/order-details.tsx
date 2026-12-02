import Image from "next/image";
import Link from "next/link";

import { AddressLines } from "@/components/storefront/account/address-card";
import { formatMoney } from "@/lib/money/money";
import type { OrderDetailsData } from "@/lib/orders/details";
import { PAYMENT_METHOD_LABEL } from "@/lib/orders/format";

/** Items, totals and addresses of an order (account page and order confirmation). */
export function OrderDetails({ order, locale }: { order: OrderDetailsData; locale: string }) {
  const money = (cents: number) => formatMoney(cents, order.currency, locale);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <>
      <section aria-labelledby="items-heading">
        <h2 id="items-heading" className="mb-2 text-lg font-semibold">
          Items
        </h2>
        <ul className="divide-y border-y">
          {order.items.map((item) => (
            <li key={item.id} className="flex gap-4 py-4">
              <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
                {item.imageUrl && (
                  <Image
                    src={item.imageUrl}
                    alt=""
                    fill
                    sizes="64px"
                    unoptimized={item.imageUrl.endsWith(".svg")}
                    className="object-cover"
                  />
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-2">
                <div>
                  {item.href ? (
                    <Link href={item.href} className="font-medium hover:underline">
                      {item.productTitle}
                    </Link>
                  ) : (
                    <span className="font-medium">{item.productTitle}</span>
                  )}
                  {item.variantTitle && (
                    <p className="text-sm text-muted-foreground">{item.variantTitle}</p>
                  )}
                  <p className="text-sm text-muted-foreground">
                    {item.quantity} × {money(item.unitPriceCents)}
                  </p>
                  {item.refundedQuantity > 0 && (
                    <p className="text-sm text-destructive">{item.refundedQuantity} refunded</p>
                  )}
                </div>
                <p className="font-medium tabular-nums">
                  {money(item.unitPriceCents * item.quantity)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-8 md:grid-cols-2">
        <section aria-labelledby="summary-heading">
          <h2 id="summary-heading" className="mb-3 text-lg font-semibold">
            Summary
          </h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{money(order.subtotalCents)}</dd>
            </div>
            {order.discounts.map((d, i) => (
              <div key={i} className="flex justify-between">
                <dt className="text-muted-foreground">
                  {d.type === "FREE_SHIPPING" ? "Free shipping" : "Discount"}
                  {d.code ? ` (${d.code})` : `: ${d.title}`}
                </dt>
                <dd className="tabular-nums">−{money(d.amountCents)}</dd>
              </div>
            ))}
            {order.discounts.length === 0 && order.discountCents > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Discount</dt>
                <dd className="tabular-nums">−{money(order.discountCents)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                Shipping{order.shippingMethodName ? ` (${order.shippingMethodName})` : ""}
              </dt>
              <dd className="tabular-nums">
                {order.shippingCents === 0 ? "Free" : money(order.shippingCents)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                {order.pricesIncludeTax ? "Tax (included)" : "Tax"}
              </dt>
              <dd className="tabular-nums">{money(order.taxCents)}</dd>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{money(order.totalCents)}</dd>
            </div>
            {order.refunds.map((r) => (
              <div key={r.id} className="flex justify-between text-destructive">
                <dt>Refunded {dateFormat.format(r.createdAt)}</dt>
                <dd className="tabular-nums">−{money(r.amountCents)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">
            Payment: {PAYMENT_METHOD_LABEL[order.paymentMethod]}
          </p>
        </section>

        <section aria-labelledby="addresses-heading" className="grid gap-6 sm:grid-cols-2">
          <h2 id="addresses-heading" className="sr-only">
            Addresses
          </h2>
          {order.shippingAddress && (
            <div>
              <h3 className="mb-2 font-semibold">Shipping address</h3>
              <AddressLines address={order.shippingAddress} locale={locale} />
            </div>
          )}
          {order.billingAddress && (
            <div>
              <h3 className="mb-2 font-semibold">Billing address</h3>
              <AddressLines address={order.billingAddress} locale={locale} />
            </div>
          )}
        </section>
      </div>
    </>
  );
}

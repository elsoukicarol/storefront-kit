import { FlaskConicalIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { TestPaymentForm } from "@/components/storefront/checkout/test-payment-form";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/money/money";
import { formatOrderNumber } from "@/lib/orders/format";
import { db } from "@/server/db";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Test payment", robots: { index: false } };

/**
 * Stands in for Stripe's hosted payment page when PAYMENT_PROVIDER=test
 * (local development, CI, demo stores). No money moves.
 */
async function TestPayment({ params }: PageProps<"/checkout/test-payment/[session]">) {
  const { session } = await params;
  const order = await db.order.findUnique({
    where: { stripeCheckoutSessionId: session },
    select: {
      number: true,
      email: true,
      totalCents: true,
      currency: true,
      paymentProvider: true,
      status: true,
    },
  });
  if (!order || order.paymentProvider !== "test") notFound();
  const [brand, prefix] = await Promise.all([getBrand(), getOrderNumberPrefix()]);
  const total = formatMoney(order.totalCents, order.currency, brand.currency.locale);

  return (
    <div className="space-y-6 rounded-xl border p-6 sm:p-8">
      <div className="flex items-start gap-3 rounded-lg border border-dashed p-3 text-sm">
        <FlaskConicalIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          <strong>Test mode.</strong> This page stands in for the payment provider. No real payment
          is taken. Add <code>STRIPE_SECRET_KEY</code> to use Stripe.
        </p>
      </div>
      <div>
        <p className="text-sm text-muted-foreground">{brand.name}</p>
        <h1 className="text-3xl font-semibold tracking-tight tabular-nums">{total}</h1>
        <p className="text-sm text-muted-foreground">
          Order {formatOrderNumber(order.number, prefix)} · {order.email}
        </p>
      </div>
      {order.status === "CANCELLED" ? (
        <p className="text-sm text-destructive">This payment session has expired.</p>
      ) : (
        <TestPaymentForm sessionId={session} total={total} />
      )}
    </div>
  );
}

export default function TestPaymentPage(props: PageProps<"/checkout/test-payment/[session]">) {
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <Suspense fallback={<Skeleton className="h-80 w-full rounded-xl" />}>
        <TestPayment {...props} />
      </Suspense>
    </div>
  );
}

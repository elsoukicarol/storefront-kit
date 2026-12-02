import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminPageHeader } from "@/components/admin/page";
import { PaymentSettings } from "@/components/admin/settings/payment-settings";
import { Skeleton } from "@/components/ui/skeleton";
import { getPaymentSettings } from "@/server/admin/settings/commerce";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Payment settings" };

async function Payments() {
  await requirePermission("settings.payments", "/admin/settings/payments");
  const [methods, brand] = await Promise.all([getPaymentSettings(), getBrand()]);
  return <PaymentSettings methods={methods} currency={brand.currency.base} />;
}

export default function PaymentSettingsPage() {
  return (
    <>
      <AdminPageHeader
        title="Payments"
        description="How customers can pay. Order limits are in your base currency."
        back={{ href: "/admin/settings", label: "Settings" }}
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Payments />
      </Suspense>
    </>
  );
}

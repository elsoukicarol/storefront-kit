import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminPageHeader } from "@/components/admin/page";
import { ShippingSettings } from "@/components/admin/settings/shipping-settings";
import { Skeleton } from "@/components/ui/skeleton";
import { countryName, regionName } from "@/lib/account/countries";
import { getShippingSettings } from "@/server/admin/settings/commerce";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Shipping settings" };

async function Shipping() {
  await requirePermission("settings.manage", "/admin/settings/shipping");
  const [zones, brand] = await Promise.all([getShippingSettings(), getBrand()]);
  const locale = brand.currency.locale;
  return (
    <ShippingSettings
      currency={brand.currency.base}
      locale={locale}
      zones={zones.map((z) => ({
        id: z.id,
        name: z.name,
        areas: z.areas,
        areaNames: z.areas.map((a) =>
          a.length === 2 ? countryName(a, locale) : (regionName(a.slice(0, 2), a) ?? a),
        ),
        rates: z.rates.map((r) => ({
          id: r.id,
          name: r.name,
          type: r.type,
          priceCents: r.priceCents,
          minValue: r.minValue,
          maxValue: r.maxValue,
          freeAboveCents: r.freeAboveCents,
          isActive: r.isActive,
        })),
      }))}
    />
  );
}

export default function ShippingSettingsPage() {
  return (
    <>
      <AdminPageHeader
        title="Shipping"
        description="Prices are in your base currency and converted at checkout for other currencies."
        back={{ href: "/admin/settings", label: "Settings" }}
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Shipping />
      </Suspense>
    </>
  );
}

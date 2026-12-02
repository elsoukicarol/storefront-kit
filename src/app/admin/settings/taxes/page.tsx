import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminPageHeader } from "@/components/admin/page";
import { TaxSettings } from "@/components/admin/settings/tax-settings";
import { Skeleton } from "@/components/ui/skeleton";
import { countryName, countryOptions, regionName } from "@/lib/account/countries";
import { getTaxSettings } from "@/server/admin/settings/commerce";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Tax settings" };

async function Taxes() {
  await requirePermission("settings.manage", "/admin/settings/taxes");
  const [{ rates, pricesIncludeTax }, brand] = await Promise.all([getTaxSettings(), getBrand()]);
  const locale = brand.currency.locale;
  return (
    <TaxSettings
      pricesIncludeTax={pricesIncludeTax}
      countries={countryOptions(locale)}
      rates={rates.map((r) => ({
        id: r.id,
        name: r.name,
        country: r.country,
        region: r.region,
        place: r.region
          ? `${regionName(r.country, r.region)}, ${countryName(r.country, locale)}`
          : countryName(r.country, locale),
        rateBps: r.rateBps,
        appliesToShipping: r.appliesToShipping,
        isActive: r.isActive,
      }))}
    />
  );
}

export default function TaxSettingsPage() {
  return (
    <>
      <AdminPageHeader
        title="Taxes"
        description="Changes apply to new checkouts; existing orders keep the tax they were charged."
        back={{ href: "/admin/settings", label: "Settings" }}
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Taxes />
      </Suspense>
    </>
  );
}

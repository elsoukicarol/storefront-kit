import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminPageHeader } from "@/components/admin/page";
import { CurrencySettings } from "@/components/admin/settings/currency-settings";
import { Skeleton } from "@/components/ui/skeleton";
import { currencyName, currencyOptions } from "@/lib/settings/currencies";
import { getCurrencySettings } from "@/server/admin/settings/currencies";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Currency settings" };

async function Currencies() {
  await requirePermission("settings.manage", "/admin/settings/currencies");
  const [currencies, brand] = await Promise.all([getCurrencySettings(), getBrand()]);
  const { base, locale } = brand.currency;
  return (
    <CurrencySettings
      base={{ code: base, name: currencyName(base, locale), locale }}
      currencies={currencies.map((c) => ({ ...c, name: currencyName(c.code, locale) }))}
      options={currencyOptions(locale, [base, ...currencies.map((c) => c.code)])}
    />
  );
}

export default function CurrencySettingsPage() {
  return (
    <>
      <AdminPageHeader
        title="Currencies"
        description="Changes apply to new carts and checkouts; existing orders keep their currency and amounts."
        back={{ href: "/admin/settings", label: "Settings" }}
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Currencies />
      </Suspense>
    </>
  );
}

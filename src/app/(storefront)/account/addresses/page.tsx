import type { Metadata } from "next";
import { Suspense } from "react";

import { AccountPageHeader, AccountSkeleton } from "@/components/storefront/account/account-page";
import { AddressBook } from "@/components/storefront/account/address-book";
import { AddressLines } from "@/components/storefront/account/address-card";
import { countryOptions } from "@/lib/account/countries";
import { getAddresses } from "@/server/account/queries";
import { requireUser } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Addresses" };

async function Addresses({ searchParams }: PageProps<"/account/addresses">) {
  const [user, params, brand] = await Promise.all([
    requireUser("/account/addresses"),
    searchParams,
    getBrand(),
  ]);
  const addresses = await getAddresses(user);
  const locale = brand.currency.locale;
  // The store's own country is a sensible default (en-US → US).
  const defaultCountry = new Intl.Locale(locale).maximize().region ?? "US";

  return (
    <>
      <AccountPageHeader
        title="Addresses"
        description="Saved addresses are offered at checkout so you don't have to type them again."
      />
      <AddressBook
        addresses={addresses}
        countries={countryOptions(locale)}
        defaultCountry={defaultCountry}
        startWithNew={params.new === "1"}
        blocks={Object.fromEntries(
          addresses.map((a) => [a.id, <AddressLines key={a.id} address={a} locale={locale} />]),
        )}
      />
    </>
  );
}

export default function AddressesPage(props: PageProps<"/account/addresses">) {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <Addresses {...props} />
    </Suspense>
  );
}

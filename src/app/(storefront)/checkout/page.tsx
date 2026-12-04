import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CheckoutForm } from "@/components/storefront/checkout/checkout-form";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { countryOptions } from "@/lib/account/countries";
import { getAddresses } from "@/server/account/queries";
import { getCurrentUser } from "@/server/auth/session";
import { getShippingZones, shippableCountries } from "@/server/checkout/data";
import { isDemoMode } from "@/server/env";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

async function Checkout({ searchParams }: PageProps<"/checkout">) {
  const [query, user, brand, zones] = await Promise.all([
    searchParams,
    getCurrentUser(),
    getBrand(),
    getShippingZones(),
  ]);

  if (!user && !brand.features.guestCheckout) {
    return (
      <div className="mx-auto max-w-md rounded-lg border p-8 text-center">
        <h2 className="mb-2 text-xl font-semibold">Sign in to check out</h2>
        <p className="mb-6 text-muted-foreground">
          You need an account to place an order. It only takes a minute.
        </p>
        <div className="flex justify-center gap-3">
          <Button asChild>
            <Link href="/sign-in?callbackUrl=/checkout">Sign in</Link>
          </Button>
          {!isDemoMode() && (
            <Button asChild variant="outline">
              <Link href="/sign-up?callbackUrl=/checkout">Create account</Link>
            </Button>
          )}
        </div>
      </div>
    );
  }

  const locale = brand.currency.locale;
  const shippable = new Set(shippableCountries(zones));
  const countries = countryOptions(locale).filter((c) => shippable.has(c.code));
  const addresses = user ? await getAddresses(user) : [];
  const cancelled = typeof query.cancelled === "string" ? query.cancelled : null;
  // Preselect the store's home country (from its locale, e.g. en-US → US) if it ships there.
  const home = new Intl.Locale(locale).maximize().region;
  const defaultCountry = countries.find((c) => c.code === home)?.code ?? countries[0]?.code ?? "";

  return (
    <CheckoutForm
      user={user ? { email: user.email, name: user.name } : null}
      addresses={addresses
        .filter((a) => shippable.has(a.country))
        .map((a) => ({
          id: a.id,
          firstName: a.firstName,
          lastName: a.lastName,
          company: a.company,
          line1: a.line1,
          line2: a.line2,
          city: a.city,
          region: a.region,
          postalCode: a.postalCode,
          country: a.country,
          phone: a.phone,
          isDefaultShipping: a.isDefaultShipping,
        }))}
      countries={countries}
      defaultCountry={defaultCountry}
      codesEnabled={brand.features.coupons}
      cancelledOrderToken={cancelled}
    />
  );
}

function CheckoutSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_24rem]" aria-busy="true">
      <div className="space-y-6">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export default function CheckoutPage(props: PageProps<"/checkout">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-3xl font-semibold tracking-tight">Checkout</h1>
      <Suspense fallback={<CheckoutSkeleton />}>
        <Checkout {...props} />
      </Suspense>
    </div>
  );
}

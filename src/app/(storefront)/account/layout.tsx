import type { Metadata } from "next";

import { Suspense } from "react";

import { AccountNav, AccountNavLinks } from "@/components/storefront/account/account-nav";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = {
  title: { template: "%s · My account", default: "My account" },
  robots: { index: false },
};

/**
 * Account area shell. The nav is static; each page checks the session itself
 * (inside <Suspense>), so nothing here waits on the request.
 */
export default async function AccountLayout({ children }: LayoutProps<"/account">) {
  const brand = await getBrand();
  const items = [
    { href: "/account", label: "Overview" },
    { href: "/account/orders", label: "Orders" },
    { href: "/account/addresses", label: "Addresses" },
    ...(brand.features.wishlist ? [{ href: "/account/wishlist", label: "Wishlist" }] : []),
    { href: "/account/profile", label: "Profile & security" },
  ];
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="grid gap-8 md:grid-cols-[13rem_1fr] md:gap-12">
        <aside>
          <p className="mb-3 hidden text-sm font-semibold md:block">My account</p>
          <Suspense fallback={<AccountNavLinks items={items} />}>
            <AccountNav items={items} />
          </Suspense>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

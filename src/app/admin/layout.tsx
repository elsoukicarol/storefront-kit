import type { Metadata } from "next";
import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = {
  title: { template: "%s · Admin", default: "Admin" },
  robots: { index: false, follow: false },
};

/**
 * Admin shell (placeholder until Phase 5a). Permission checks live in each page
 * and action, never only here: layouts don't re-run on client navigation.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const brand = await getBrand();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/admin" aria-label={`${brand.name} admin`}>
            <BrandLogo brand={brand} className="h-7 w-auto" />
          </Link>
          <nav aria-label="Admin" className="flex gap-4 text-sm">
            <Link href="/admin" className="hover:underline">
              Dashboard
            </Link>
            <Link href="/admin/settings" className="hover:underline">
              Settings
            </Link>
            <Link href="/admin/staff" className="hover:underline">
              Staff
            </Link>
          </nav>
          <Link href="/" className="ml-auto text-sm text-muted-foreground hover:underline">
            View store
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        {children}
      </main>
    </div>
  );
}

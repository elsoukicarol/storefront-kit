import { SearchIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminMobileNav } from "@/components/admin/mobile-nav";
import { DemoBanner } from "@/components/demo-banner";
import { AdminNavLinks } from "@/components/admin/nav-links";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SkipLink } from "@/components/ui/skip-link";
import { Toaster } from "@/components/ui/sonner";
import { ADMIN_NAV } from "@/lib/admin/nav";
import { can, isStaffRole } from "@/lib/permissions/permissions";
import { getCurrentUser } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = {
  title: { template: "%s · Admin", default: "Admin" },
  robots: { index: false, follow: false },
};

/** Nav sections this user may see (empty for anyone who isn't staff). */
async function visibleNav() {
  const user = await getCurrentUser();
  if (!user || !isStaffRole(user.role)) return { user: null, sections: [] };
  const sections = ADMIN_NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => can(user.role, i.permission)),
  })).filter((s) => s.items.length > 0);
  return { user, sections };
}

async function Sidebar() {
  const { sections } = await visibleNav();
  return <AdminNavLinks sections={sections} />;
}

async function MobileNav() {
  const [{ sections }, brand] = await Promise.all([visibleNav(), getBrand()]);
  if (sections.length === 0) return null;
  return <AdminMobileNav sections={sections} storeName={brand.name} />;
}

async function UserBadge() {
  const { user } = await visibleNav();
  if (!user) return null;
  return (
    <span className="hidden text-sm text-muted-foreground sm:inline" title={user.email}>
      {user.name ?? user.email} · {user.role.toLowerCase()}
    </span>
  );
}

function NavSkeleton() {
  return (
    <div className="grid gap-2" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

/**
 * Admin shell. Permission checks live in each page and action, never only
 * here: layouts don't re-run on client navigation.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const brand = await getBrand();
  return (
    <div className="flex min-h-dvh bg-muted/30">
      <SkipLink />
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r bg-background p-4 lg:flex">
        <Link href="/admin" aria-label={`${brand.name} admin home`} className="px-3 pt-1">
          <BrandLogo brand={brand} eager className="h-7 w-auto" />
        </Link>
        <Suspense fallback={<NavSkeleton />}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <DemoBanner />
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <Suspense fallback={null}>
            <MobileNav />
          </Suspense>
          <form action="/admin/search" role="search" className="relative w-full max-w-sm">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              name="q"
              type="search"
              placeholder="Search orders, customers, products"
              aria-label="Search the admin"
              className="h-9 pl-8"
            />
          </form>
          <div className="ml-auto flex items-center gap-4">
            <Suspense fallback={null}>
              <UserBadge />
            </Suspense>
            <Link
              href="/"
              className="text-sm whitespace-nowrap text-muted-foreground hover:underline"
            >
              View store
            </Link>
          </div>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 outline-none sm:px-6"
        >
          {children}
        </main>
      </div>
      {/* Top: the sticky save bars sit at the bottom, and a toast must never cover them. */}
      <Toaster position="top-center" />
    </div>
  );
}

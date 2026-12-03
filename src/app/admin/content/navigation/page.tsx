import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { cn } from "cn";

import { MenuEditor } from "@/components/admin/content/menu-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { MENU_LOCATION_LABEL, MENU_LOCATIONS, type MenuLocation } from "@/lib/content/admin";
import { getAdminMenu, menuLinkSuggestions } from "@/server/admin/content/service";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Navigation" };

const PATH = "/admin/content/navigation";

async function Navigation({ searchParams }: PageProps<"/admin/content/navigation">) {
  await requirePermission("content.manage", PATH);
  const { menu } = await searchParams;
  const location: MenuLocation = menu === "footer" ? "FOOTER" : "HEADER";
  const [items, suggestions] = await Promise.all([getAdminMenu(location), menuLinkSuggestions()]);
  return (
    <div className="grid grid-cols-1 gap-6">
      <nav aria-label="Menus" className="flex gap-2">
        {MENU_LOCATIONS.map((l) => (
          <Link
            key={l}
            href={l === "HEADER" ? PATH : `${PATH}?menu=footer`}
            aria-current={l === location ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm hover:bg-muted",
              l === location && "border-primary bg-primary/10 text-primary-text",
            )}
          >
            {MENU_LOCATION_LABEL[l]}
          </Link>
        ))}
      </nav>
      <MenuEditor key={location} location={location} initial={items} suggestions={suggestions} />
    </div>
  );
}

export default function NavigationPage(props: PageProps<"/admin/content/navigation">) {
  return (
    <>
      <AdminPageHeader
        title="Navigation"
        description="The links in your store's header and footer."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Navigation {...props} />
      </Suspense>
    </>
  );
}

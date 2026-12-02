import { BoxesIcon, PackageIcon, PlusIcon, TriangleAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageHeader, Panel } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { can } from "@/lib/permissions/permissions";
import { inventorySummary } from "@/server/admin/inventory/queries";
import { getProductCounts } from "@/server/admin/products/queries";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Dashboard" };

/** Overview until the analytics dashboard (sales, charts) arrives in Phase 5c. */
async function Overview({ searchParams }: PageProps<"/admin">) {
  const user = await requirePermission("dashboard.view", "/admin");
  const [{ welcome }, counts, stock] = await Promise.all([
    searchParams,
    getProductCounts(),
    inventorySummary(),
  ]);
  const tiles = [
    {
      label: "Active products",
      value: counts.active,
      href: "/admin/products?status=ACTIVE",
      icon: PackageIcon,
    },
    {
      label: "Drafts",
      value: counts.draft,
      href: "/admin/products?status=DRAFT",
      icon: PackageIcon,
    },
    { label: "Running low", value: stock.low, href: "/admin/inventory?level=low", icon: BoxesIcon },
    {
      label: "Out of stock",
      value: stock.out,
      href: "/admin/inventory?level=out&sort=product&dir=asc",
      icon: TriangleAlertIcon,
    },
  ];
  return (
    <>
      <AdminPageHeader
        title="Dashboard"
        description={
          welcome
            ? `Welcome to the team, ${user.name ?? user.email}!`
            : `Signed in as ${user.email} (${user.role.toLowerCase()}).`
        }
        actions={
          can(user.role, "products.write") && (
            <Button asChild>
              <Link href="/admin/products/new">
                <PlusIcon /> Add product
              </Link>
            </Button>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className="rounded-lg border bg-background p-4 transition-colors hover:bg-muted/50"
          >
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              {t.label}
              <t.icon className="size-4" aria-hidden />
            </div>
            <p className="mt-2 text-3xl font-semibold tabular-nums">{t.value.toLocaleString()}</p>
          </Link>
        ))}
      </div>
      <Panel
        className="mt-6"
        title="Sales analytics"
        description="Revenue, orders and charts arrive with the analytics dashboard."
      >
        <p className="p-4 text-sm text-muted-foreground">
          Until then, manage your catalog from{" "}
          <Link href="/admin/products" className="underline underline-offset-2">
            Products
          </Link>{" "}
          and keep stock up to date in{" "}
          <Link href="/admin/inventory" className="underline underline-offset-2">
            Inventory
          </Link>
          .
        </p>
      </Panel>
    </>
  );
}

export default function AdminHome(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Overview {...props} />
    </Suspense>
  );
}

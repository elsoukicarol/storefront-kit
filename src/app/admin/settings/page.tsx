import { CoinsIcon, CreditCardIcon, PaletteIcon, PercentIcon, TruckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { can, type Permission } from "@/lib/permissions/permissions";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Settings" };

const SECTIONS: {
  href: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: Permission;
}[] = [
  {
    href: "/admin/settings/brand",
    title: "Brand and theme",
    description: "Store name, logo, colors, fonts, announcement bar, contact and social links.",
    icon: PaletteIcon,
    permission: "settings.manage",
  },
  {
    href: "/admin/settings/shipping",
    title: "Shipping",
    description:
      "Where you ship, rates by weight or order total, free-shipping thresholds, local pickup.",
    icon: TruckIcon,
    permission: "settings.manage",
  },
  {
    href: "/admin/settings/taxes",
    title: "Taxes",
    description: "Tax rates by country or state, and whether your prices include tax.",
    icon: PercentIcon,
    permission: "settings.manage",
  },
  {
    href: "/admin/settings/currencies",
    title: "Currencies",
    description: "Other currencies shoppers can see prices and pay in, with exchange rates.",
    icon: CoinsIcon,
    permission: "settings.manage",
  },
  {
    href: "/admin/settings/payments",
    title: "Payments",
    description: "Stripe connection, cash on delivery and bank transfer.",
    icon: CreditCardIcon,
    permission: "settings.payments",
  },
];

async function Sections() {
  const user = await requirePermission("settings.manage", "/admin/settings");
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {SECTIONS.filter((s) => can(user.role, s.permission)).map((s) => (
        <li key={s.href}>
          <Link
            href={s.href}
            className="flex h-full gap-3 rounded-lg border p-4 transition-colors hover:bg-muted/50"
          >
            <s.icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              <span className="block font-medium">{s.title}</span>
              <span className="block text-sm text-muted-foreground">{s.description}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function AdminSettings() {
  return (
    <>
      <AdminPageHeader title="Settings" />
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <Sections />
      </Suspense>
    </>
  );
}

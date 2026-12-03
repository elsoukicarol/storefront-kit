"use client";

import {
  BoxesIcon,
  ContactIcon,
  FilePenLineIcon,
  FileTextIcon,
  FileUpIcon,
  FolderTreeIcon,
  GalleryHorizontalIcon,
  HistoryIcon,
  LayersIcon,
  LayoutDashboardIcon,
  MailIcon,
  MailsIcon,
  MenuIcon,
  MessageSquareTextIcon,
  PackageIcon,
  SettingsIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  TicketPercentIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "cn";

import { activeNavHref, type AdminNavItem } from "@/lib/admin/nav";

const ICONS = {
  dashboard: LayoutDashboardIcon,
  orders: ShoppingBagIcon,
  drafts: FilePenLineIcon,
  customers: ContactIcon,
  newsletter: MailIcon,
  products: PackageIcon,
  inventory: BoxesIcon,
  import: FileUpIcon,
  staff: UsersIcon,
  audit: HistoryIcon,
  settings: SettingsIcon,
  discounts: TicketPercentIcon,
  abandoned: ShoppingCartIcon,
  reviews: MessageSquareTextIcon,
  pages: FileTextIcon,
  banners: GalleryHorizontalIcon,
  navigation: MenuIcon,
  emails: MailsIcon,
  categories: FolderTreeIcon,
  collections: LayersIcon,
} as const;

export function AdminNavLinks({
  sections,
  onNavigate,
}: {
  sections: { title?: string; items: AdminNavItem[] }[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = activeNavHref(
    pathname,
    sections.flatMap((s) => s.items.map((i) => i.href)),
  );
  return (
    <nav aria-label="Admin" className="grid gap-5">
      {sections.map((section, i) => (
        <div key={section.title ?? i} className="grid gap-1">
          {section.title && (
            <p className="px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {section.title}
            </p>
          )}
          {section.items.map((item) => {
            const Icon = ICONS[item.icon];
            const current = item.href === active;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-muted",
                  current && "bg-muted font-medium",
                )}
              >
                <Icon className="size-4 text-muted-foreground" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

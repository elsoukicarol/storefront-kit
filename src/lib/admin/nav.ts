import type { Permission } from "@/lib/permissions/permissions";

/**
 * Admin sidebar. Links are hidden when the role lacks the permission, but
 * hiding is only a convenience: every page and action checks again.
 */
export type AdminNavItem = {
  href: string;
  label: string;
  icon: "dashboard" | "products" | "inventory" | "import" | "staff" | "audit" | "settings";
  permission: Permission;
};

export const ADMIN_NAV: { title?: string; items: AdminNavItem[] }[] = [
  {
    items: [
      { href: "/admin", label: "Dashboard", icon: "dashboard", permission: "dashboard.view" },
    ],
  },
  {
    title: "Catalog",
    items: [
      { href: "/admin/products", label: "Products", icon: "products", permission: "products.read" },
      {
        href: "/admin/inventory",
        label: "Inventory",
        icon: "inventory",
        permission: "products.read",
      },
      {
        href: "/admin/products/import",
        label: "Import / export",
        icon: "import",
        permission: "products.import",
      },
    ],
  },
  {
    title: "Store",
    items: [
      { href: "/admin/staff", label: "Staff", icon: "staff", permission: "staff.manage" },
      { href: "/admin/audit", label: "Audit log", icon: "audit", permission: "audit.view" },
      {
        href: "/admin/settings",
        label: "Settings",
        icon: "settings",
        permission: "settings.manage",
      },
    ],
  },
];

/** The nav item that owns `pathname`: the longest matching href wins. */
export function activeNavHref(pathname: string, hrefs: readonly string[]): string | null {
  let best: string | null = null;
  for (const href of hrefs) {
    const matches =
      href === "/admin"
        ? pathname === "/admin"
        : pathname === href || pathname.startsWith(`${href}/`);
    if (matches && (!best || href.length > best.length)) best = href;
  }
  return best;
}

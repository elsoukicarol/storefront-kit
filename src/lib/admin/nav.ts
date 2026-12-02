import type { Permission } from "@/lib/permissions/permissions";

/**
 * Admin sidebar. Links are hidden when the role lacks the permission, but
 * hiding is only a convenience: every page and action checks again.
 */
export type AdminNavItem = {
  href: string;
  label: string;
  icon:
    | "dashboard"
    | "orders"
    | "drafts"
    | "customers"
    | "newsletter"
    | "products"
    | "inventory"
    | "import"
    | "staff"
    | "audit"
    | "settings"
    | "discounts"
    | "abandoned"
    | "reviews"
    | "pages"
    | "banners"
    | "navigation"
    | "emails"
    | "categories"
    | "collections";
  permission: Permission;
};

export const ADMIN_NAV: { title?: string; items: AdminNavItem[] }[] = [
  {
    items: [
      { href: "/admin", label: "Dashboard", icon: "dashboard", permission: "dashboard.view" },
    ],
  },
  {
    title: "Sales",
    items: [
      { href: "/admin/orders", label: "Orders", icon: "orders", permission: "orders.read" },
      {
        href: "/admin/orders/drafts",
        label: "Draft orders",
        icon: "drafts",
        permission: "orders.create",
      },
      {
        href: "/admin/customers",
        label: "Customers",
        icon: "customers",
        permission: "customers.read",
      },
      {
        href: "/admin/customers/subscribers",
        label: "Subscribers",
        icon: "newsletter",
        permission: "customers.read",
      },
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
        href: "/admin/categories",
        label: "Categories",
        icon: "categories",
        permission: "catalog.manage",
      },
      {
        href: "/admin/collections",
        label: "Collections",
        icon: "collections",
        permission: "catalog.manage",
      },
      {
        href: "/admin/products/import",
        label: "Import / export",
        icon: "import",
        permission: "products.import",
      },
      {
        href: "/admin/reviews",
        label: "Reviews",
        icon: "reviews",
        permission: "reviews.moderate",
      },
    ],
  },
  {
    title: "Marketing",
    items: [
      {
        href: "/admin/discounts",
        label: "Discounts",
        icon: "discounts",
        permission: "marketing.manage",
      },
      {
        href: "/admin/abandoned-checkouts",
        label: "Abandoned checkouts",
        icon: "abandoned",
        permission: "marketing.manage",
      },
    ],
  },
  {
    title: "Content",
    items: [
      { href: "/admin/content/pages", label: "Pages", icon: "pages", permission: "content.manage" },
      {
        href: "/admin/content/banners",
        label: "Banners",
        icon: "banners",
        permission: "content.manage",
      },
      {
        href: "/admin/content/navigation",
        label: "Navigation",
        icon: "navigation",
        permission: "content.manage",
      },
      {
        href: "/admin/content/emails",
        label: "Email templates",
        icon: "emails",
        permission: "content.manage",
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

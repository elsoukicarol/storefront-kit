"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "cn";

export type AccountNavItem = { href: string; label: string };

/** Highlights the current page. Reads the URL, so render it inside <Suspense>. */
export function AccountNav({ items }: { items: AccountNavItem[] }) {
  return <AccountNavLinks items={items} pathname={usePathname()} />;
}

/** Same links without the highlight; the Suspense fallback for `AccountNav`. */
export function AccountNavLinks({
  items,
  pathname,
}: {
  items: AccountNavItem[];
  pathname?: string;
}) {
  return (
    <nav aria-label="Account">
      <ul className="-mx-1 flex gap-1 overflow-x-auto pb-1 md:mx-0 md:flex-col md:overflow-visible">
        {items.map((item) => {
          const active =
            pathname !== undefined &&
            (item.href === "/account" ? pathname === item.href : pathname.startsWith(item.href));
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block rounded-md px-3 py-2 text-sm transition-colors hover:bg-muted",
                  active ? "bg-muted font-medium" : "text-muted-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

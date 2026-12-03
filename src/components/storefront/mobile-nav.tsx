"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { MenuLink } from "@/server/catalog/queries";

/** The storefront menu on small screens. `children` goes below the links (e.g. the currency picker). */
export function MobileNav({
  links,
  storeName,
  children,
}: {
  links: MenuLink[];
  storeName: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-80 overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{storeName}</SheetTitle>
        </SheetHeader>
        <nav aria-label="Mobile" className="px-4 pb-8">
          <ul className="space-y-1">
            {links.map((link) => (
              <li key={link.id}>
                <Link
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-3 py-2 font-medium hover:bg-muted"
                >
                  {link.label}
                </Link>
                {link.children.length > 0 && (
                  <ul className="ml-3 border-l border-border pl-2">
                    {link.children.map((child) => (
                      <li key={child.id}>
                        <Link
                          href={child.href}
                          onClick={() => setOpen(false)}
                          className="block rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          {child.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </nav>
        {children && <div className="px-7 pb-8">{children}</div>}
      </SheetContent>
    </Sheet>
  );
}

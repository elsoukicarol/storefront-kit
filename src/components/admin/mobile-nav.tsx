"use client";

import { MenuIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { AdminNavItem } from "@/lib/admin/nav";

import { AdminNavLinks } from "./nav-links";

export function AdminMobileNav({
  sections,
  storeName,
}: {
  sections: { title?: string; items: AdminNavItem[] }[];
  storeName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open admin menu">
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 p-4">
        <SheetHeader className="px-3">
          <SheetTitle>{storeName} admin</SheetTitle>
        </SheetHeader>
        <AdminNavLinks sections={sections} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

import { ChevronDownIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { BrandConfig } from "@/lib/brand/schema";
import { getMenu } from "@/server/catalog/queries";
import { getCurrencies, getRequestCurrency } from "@/server/currency";

import { AccountMenu } from "./account-menu";
import { CartSheet } from "./cart/cart-sheet";
import { CurrencySwitcher } from "./currency-switcher";
import { MobileNav } from "./mobile-nav";

async function CurrencyControl() {
  const [current, all] = await Promise.all([getRequestCurrency(), getCurrencies()]);
  return <CurrencySwitcher current={current.code} options={all.map((c) => c.code)} />;
}

export async function Header({ brand }: { brand: BrandConfig }) {
  const links = await getMenu("HEADER");
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-4 sm:px-6">
        <MobileNav links={links} storeName={brand.name}>
          {/* Phones: no room in the header, so the currency picker lives in the menu. */}
          <div className="flex items-center justify-between gap-3 sm:hidden">
            <span className="text-sm text-muted-foreground">Prices in</span>
            <Suspense fallback={null}>
              <CurrencyControl />
            </Suspense>
          </div>
        </MobileNav>
        {/* The logo gives way before the cart does on narrow phones. */}
        <Link href="/" className="min-w-0" aria-label={`${brand.name} home`}>
          <BrandLogo
            brand={brand}
            eager
            className="h-8 w-auto max-w-full object-contain object-left"
          />
        </Link>

        <nav aria-label="Main" className="hidden flex-1 lg:block">
          <ul className="flex items-center gap-1">
            {links.map((link) =>
              link.children.length > 0 ? (
                <li key={link.id}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" className="gap-1">
                        {link.label}
                        <ChevronDownIcon className="size-4 opacity-60" aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="min-w-48">
                      <DropdownMenuItem asChild>
                        <Link href={link.href}>All {link.label.toLowerCase()}</Link>
                      </DropdownMenuItem>
                      {link.children.map((child) => (
                        <DropdownMenuItem key={child.id} asChild>
                          <Link href={child.href}>{child.label}</Link>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ) : (
                <li key={link.id}>
                  <Button variant="ghost" asChild>
                    <Link href={link.href}>{link.label}</Link>
                  </Button>
                </li>
              ),
            )}
          </ul>
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <form action="/search" role="search" className="relative hidden sm:block">
            <label htmlFor="header-search" className="sr-only">
              Search products
            </label>
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="header-search"
              name="q"
              type="search"
              placeholder="Search"
              className="h-9 w-44 pl-8 lg:w-56"
            />
          </form>
          <Button variant="ghost" size="icon" asChild className="sm:hidden">
            <Link href="/search" aria-label="Search">
              <SearchIcon />
            </Link>
          </Button>
          <div className="hidden sm:block">
            <Suspense fallback={<div className="w-[5.5rem]" />}>
              <CurrencyControl />
            </Suspense>
          </div>
          <Suspense fallback={<div className="size-8" />}>
            <AccountMenu wishlist={brand.features.wishlist} />
          </Suspense>
          <CartSheet />
        </div>
      </div>
    </header>
  );
}

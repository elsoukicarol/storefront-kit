import { UserIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isStaffRole } from "@/lib/permissions/permissions";
import { getCurrentUser } from "@/server/auth/session";

import { CartSessionSync } from "./cart/cart-provider";
import { SignOutMenuItem } from "./sign-out-item";

/** Header account control. Reads the session, so it renders inside <Suspense>. */
export async function AccountMenu({ wishlist }: { wishlist: boolean }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <>
        <CartSessionSync userId={null} />
        <Button variant="ghost" size="icon" asChild>
          <Link href="/sign-in" aria-label="Sign in" data-testid="account-link">
            <UserIcon />
          </Link>
        </Button>
      </>
    );
  }
  return (
    <>
      <CartSessionSync userId={user.id} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Account menu" data-testid="account-menu">
            <UserIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate font-medium">{user.name ?? "My account"}</span>
            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/account">Account</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/account/orders">Orders</Link>
          </DropdownMenuItem>
          {wishlist && (
            <DropdownMenuItem asChild>
              <Link href="/account/wishlist">Wishlist</Link>
            </DropdownMenuItem>
          )}
          {isStaffRole(user.role) && (
            <DropdownMenuItem asChild>
              <Link href="/admin">Admin</Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <SignOutMenuItem />
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

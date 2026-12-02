"use client";

import { useTransition } from "react";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { signOutAction } from "@/server/actions/auth";

/**
 * Calls the action directly: a <form> inside the menu would be unmounted when the
 * menu closes on select, racing (and sometimes cancelling) the submission.
 */
export function SignOutMenuItem() {
  const [pending, startTransition] = useTransition();
  return (
    <DropdownMenuItem disabled={pending} onSelect={() => startTransition(() => signOutAction())}>
      {pending ? "Signing out…" : "Sign out"}
    </DropdownMenuItem>
  );
}

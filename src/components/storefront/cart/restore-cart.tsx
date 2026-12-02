"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { restoreCartAction } from "@/server/actions/checkout";

import { requestCartRefresh, restoreGuestCart } from "./cart-provider";

const MESSAGES = {
  "other-account": {
    title: "This cart belongs to another account",
    body: "Sign out and sign in with the account that started this checkout to pick it up.",
  },
  invalid: {
    title: "This link has expired",
    body: "The cart may already have been ordered or emptied. Your current cart is still saved.",
  },
} as const;

/** Runs once: brings the saved cart back and continues to checkout. */
export function RestoreCart() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const started = useRef(false);
  const [problem, setProblem] = useState<keyof typeof MESSAGES | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void restoreCartAction(token).then((result) => {
      switch (result.status) {
        case "guest":
          restoreGuestCart(result.lines, result.checkoutId);
          router.replace("/checkout");
          break;
        case "saved":
          requestCartRefresh();
          router.replace("/checkout");
          break;
        case "sign-in":
          router.replace(`/sign-in?callbackUrl=${encodeURIComponent("/checkout")}`);
          break;
        default:
          setProblem(result.status);
      }
    });
  }, [token, router]);

  if (!problem) {
    return (
      <p role="status" className="text-muted-foreground">
        Restoring your cart…
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">{MESSAGES[problem].title}</h1>
      <p className="text-muted-foreground">{MESSAGES[problem].body}</p>
      <Button asChild>
        <Link href="/cart">Go to your cart</Link>
      </Button>
    </div>
  );
}

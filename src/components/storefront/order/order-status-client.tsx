"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useCart } from "@/components/storefront/cart/cart-provider";

/**
 * The payment page sends shoppers back before our webhook has necessarily
 * arrived. Re-render every couple of seconds until the order is confirmed.
 */
export function PaymentPoller({ active }: { active: boolean }) {
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!active) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (attempts > 30) {
        window.clearInterval(timer);
        setGaveUp(true);
        return;
      }
      router.refresh();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [active, router]);

  if (!active || !gaveUp) return null;
  return (
    <p className="text-sm text-muted-foreground" role="status">
      This is taking longer than usual. You&apos;ll get an email as soon as your payment is
      confirmed, so it&apos;s safe to leave this page.
    </p>
  );
}

/** Take the items of a confirmed order out of the cart. */
export function ClearPurchasedItems({
  orderKey,
  variantIds,
  active,
}: {
  orderKey: string;
  variantIds: string[];
  active: boolean;
}) {
  const { removePurchased } = useCart();
  const ids = variantIds.join(",");
  useEffect(() => {
    if (active) removePurchased(orderKey, ids.split(","));
  }, [active, orderKey, ids, removePurchased]);
  return null;
}

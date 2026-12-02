import type { Metadata } from "next";
import { Suspense } from "react";

import { RestoreCart } from "@/components/storefront/cart/restore-cart";

export const metadata: Metadata = {
  title: "Restoring your cart",
  robots: { index: false, follow: false },
};

/** The link in an abandoned-checkout reminder. The work happens in the browser. */
export default function RecoverCartPage() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <Suspense fallback={<p className="text-muted-foreground">Restoring your cart…</p>}>
        <RestoreCart />
      </Suspense>
    </div>
  );
}

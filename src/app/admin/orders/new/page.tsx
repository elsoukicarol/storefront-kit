import type { Metadata } from "next";
import { Suspense } from "react";

import { FreshForm } from "@/components/admin/fresh-form";
import { AdminPageHeader } from "@/components/admin/page";
import { DraftEditor } from "@/components/admin/orders/draft-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { countryOptions } from "@/lib/account/countries";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Create order" };

async function NewDraft() {
  await requirePermission("orders.create", "/admin/orders/new");
  const brand = await getBrand();
  const locale = brand.currency.locale;
  const home = new Intl.Locale(locale).maximize().region ?? "";
  return (
    <FreshForm>
      <DraftEditor
        currency={brand.currency.base}
        locale={locale}
        countries={countryOptions(locale)}
        initial={{
          orderId: null,
          customerId: null,
          customerLabel: null,
          email: "",
          lines: [],
          address: {
            firstName: "",
            lastName: "",
            company: "",
            line1: "",
            line2: "",
            city: "",
            region: "",
            postalCode: "",
            country: home,
            phone: "",
          },
          shipping: { kind: "rate", rateId: "" },
          discountCents: 0,
          discountReason: "",
          customerNote: "",
        }}
      />
    </FreshForm>
  );
}

export default function NewDraftPage() {
  return (
    <>
      <AdminPageHeader
        title="Create order"
        description="For phone, email or social-media sales. Save it as a draft, then send a payment link or record a payment."
        back={{ href: "/admin/orders/drafts", label: "Draft orders" }}
      />
      <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
        <NewDraft />
      </Suspense>
    </>
  );
}

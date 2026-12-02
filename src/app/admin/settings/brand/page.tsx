import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminPageHeader } from "@/components/admin/page";
import { BrandEditor } from "@/components/admin/settings/brand-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { EDITABLE_BRAND_KEYS, type BrandForm } from "@/lib/brand/overrides";
import { getBrandSettings } from "@/server/admin/settings/brand";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Brand and theme" };

async function Brand() {
  await requirePermission("settings.manage", "/admin/settings/brand");
  const { brand, defaults, overrides } = await getBrandSettings();
  const form = Object.fromEntries(EDITABLE_BRAND_KEYS.map((k) => [k, brand[k]])) as BrandForm;
  return (
    <BrandEditor
      // Remount after a save or reset so the form shows what was stored.
      key={JSON.stringify(overrides)}
      initial={form}
      defaults={defaults}
      customized={EDITABLE_BRAND_KEYS.some((k) => k in overrides)}
    />
  );
}

export default function BrandSettingsPage() {
  return (
    <>
      <AdminPageHeader
        title="Brand and theme"
        description="How your store looks. Changes go live when you save."
        back={{ href: "/admin/settings", label: "Settings" }}
      />
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <Brand />
      </Suspense>
    </>
  );
}

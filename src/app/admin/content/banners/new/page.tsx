import type { Metadata } from "next";
import { Suspense } from "react";

import { FreshForm } from "@/components/admin/fresh-form";
import { BannerEditor } from "@/components/admin/content/banner-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Add banner" };

async function NewBanner() {
  await requirePermission("content.manage", "/admin/content/banners/new");
  return (
    <FreshForm>
      <BannerEditor
        initial={{
          id: null,
          placement: "hero",
          title: "",
          subtitle: "",
          ctaLabel: "",
          ctaHref: "",
          imageUrl: null,
          mobileImageUrl: null,
          isActive: true,
          startsAt: null,
          endsAt: null,
        }}
      />
    </FreshForm>
  );
}

export default function NewBannerPage() {
  return (
    <>
      <AdminPageHeader
        title="Add banner"
        back={{ href: "/admin/content/banners", label: "Banners" }}
      />
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <NewBanner />
      </Suspense>
    </>
  );
}

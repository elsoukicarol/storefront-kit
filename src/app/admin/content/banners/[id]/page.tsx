import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BannerEditor } from "@/components/admin/content/banner-editor";
import { AdminPageHeader, ToneBadge } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BANNER_STATUS_LABEL,
  BANNER_STATUS_TONE,
  bannerStatus,
  type BannerPlacement,
} from "@/lib/content/admin";
import { getBanner } from "@/server/admin/content/service";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Banner" };

async function EditBanner({ params }: PageProps<"/admin/content/banners/[id]">) {
  const { id } = await params;
  await requirePermission("content.manage", `/admin/content/banners/${id}`);
  const banner = await getBanner(id);
  if (!banner) notFound();
  const status = bannerStatus(banner, new Date());
  return (
    <>
      <AdminPageHeader
        title={banner.title}
        description={
          <ToneBadge tone={BANNER_STATUS_TONE[status]}>{BANNER_STATUS_LABEL[status]}</ToneBadge>
        }
        back={{ href: "/admin/content/banners", label: "Banners" }}
      />
      <BannerEditor
        key={`${banner.id}-${banner.title}-${banner.position}`}
        initial={{
          id: banner.id,
          placement: banner.placement === "promo" ? "promo" : ("hero" as BannerPlacement),
          title: banner.title,
          subtitle: banner.subtitle ?? "",
          ctaLabel: banner.ctaLabel ?? "",
          ctaHref: banner.ctaHref ?? "",
          imageUrl: banner.imageUrl,
          mobileImageUrl: banner.mobileImageUrl,
          isActive: banner.isActive,
          startsAt: banner.startsAt?.toISOString() ?? null,
          endsAt: banner.endsAt?.toISOString() ?? null,
        }}
      />
    </>
  );
}

export default function BannerPage(props: PageProps<"/admin/content/banners/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <EditBanner {...props} />
    </Suspense>
  );
}

import { GalleryHorizontalIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { MoveButtons } from "@/components/admin/move-buttons";
import { AdminPageHeader, EmptyState, Panel, ToneBadge } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BANNER_PLACEMENT_LABEL,
  BANNER_PLACEMENTS,
  BANNER_STATUS_LABEL,
  BANNER_STATUS_TONE,
  bannerStatus,
} from "@/lib/content/admin";
import { moveBannerAction } from "@/server/actions/admin/content";
import { listBanners } from "@/server/admin/content/service";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Banners" };

async function Banners() {
  await requirePermission("content.manage", "/admin/content/banners");
  const [banners, brand] = await Promise.all([listBanners(), getBrand()]);
  const now = new Date();
  const date = new Intl.DateTimeFormat(brand.currency.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (
    <div className="grid grid-cols-1 gap-6">
      {BANNER_PLACEMENTS.map((placement) => {
        const rows = banners.filter((b) => b.placement === placement);
        return (
          <Panel
            key={placement}
            title={BANNER_PLACEMENT_LABEL[placement]}
            description={
              placement === "hero"
                ? "Large slides at the top of the home page, in this order."
                : "A short highlighted message further down the home page. The first live one shows."
            }
          >
            {rows.length === 0 ? (
              <EmptyState icon={<GalleryHorizontalIcon />} title="No banners here yet" />
            ) : (
              <ol className="divide-y text-sm">
                {rows.map((b, i) => {
                  const status = bannerStatus(b, now);
                  return (
                    <li key={b.id} className="flex items-center gap-3 px-4 py-2">
                      {b.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail
                        <img
                          src={b.imageUrl}
                          alt=""
                          className="hidden h-10 w-16 rounded object-cover sm:block"
                        />
                      ) : (
                        <span className="hidden h-10 w-16 rounded bg-muted sm:block" />
                      )}
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/admin/content/banners/${b.id}`}
                          className="font-medium hover:underline"
                        >
                          {b.title}
                        </Link>
                        <div className="text-xs text-muted-foreground">
                          {status === "scheduled" && b.startsAt
                            ? `Starts ${date.format(b.startsAt)}`
                            : b.endsAt
                              ? `${status === "ended" ? "Ended" : "Ends"} ${date.format(b.endsAt)}`
                              : "No end date"}
                        </div>
                      </div>
                      <ToneBadge tone={BANNER_STATUS_TONE[status]}>
                        {BANNER_STATUS_LABEL[status]}
                      </ToneBadge>
                      <MoveButtons
                        action={moveBannerAction}
                        id={b.id}
                        title={b.title}
                        first={i === 0}
                        last={i === rows.length - 1}
                      />
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        );
      })}
    </div>
  );
}

export default function BannersPage() {
  return (
    <>
      <AdminPageHeader
        title="Banners"
        description="Home page slides and promotions. Schedule them ahead for a sale."
        actions={
          <Button asChild>
            <Link href="/admin/content/banners/new">
              <PlusIcon /> Add banner
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Banners />
      </Suspense>
    </>
  );
}

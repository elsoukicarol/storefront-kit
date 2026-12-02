import Link from "next/link";

import type { BrandConfig } from "@/lib/brand/schema";

export function AnnouncementBar({ announcement }: Pick<BrandConfig, "announcement">) {
  if (!announcement.enabled || !announcement.text) return null;
  return (
    <div className="bg-primary px-4 py-2 text-center text-sm text-primary-foreground">
      {announcement.href ? (
        <Link href={announcement.href} className="underline-offset-4 hover:underline">
          {announcement.text}
        </Link>
      ) : (
        announcement.text
      )}
    </div>
  );
}

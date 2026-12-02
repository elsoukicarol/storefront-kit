import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import brandConfig from "../../../brand.config";
import { resolveBrand } from "@/lib/brand/resolve";
import type { BrandConfig } from "@/lib/brand/schema";
import { db } from "@/server/db";

export const BRAND_CACHE_TAG = "brand";

/**
 * The effective brand for this store: brand.config.ts + admin overrides.
 *
 * Cached and tagged; settings mutations call `updateTag(BRAND_CACHE_TAG)` so a
 * saved change shows up immediately. The short `minutes` lifetime is only a
 * safety net for out-of-band DB edits.
 */
export async function getBrand(): Promise<BrandConfig> {
  "use cache";
  cacheTag(BRAND_CACHE_TAG);

  try {
    const settings = await db.storeSettings.findUnique({
      where: { id: 1 },
      select: { brandOverrides: true },
    });
    const { brand, rejectedKeys } = resolveBrand(brandConfig, settings?.brandOverrides);
    if (rejectedKeys.length > 0) {
      console.warn(`[brand] Ignoring invalid overrides for: ${rejectedKeys.join(", ")}`);
    }
    cacheLife("minutes");
    return brand;
  } catch (error) {
    // The storefront must still render (with the config defaults) if the DB is
    // briefly unreachable. Retry soon rather than caching the fallback.
    console.error("[brand] Could not load brand overrides, using brand.config.ts", error);
    cacheLife("seconds");
    return resolveBrand(brandConfig, undefined).brand;
  }
}

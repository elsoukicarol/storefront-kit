import { revalidateTag } from "next/cache";

import { CATALOG_TAG, CONTENT_TAG } from "@/server/catalog/queries";
import { rejectUnauthorizedCron } from "@/server/cron";
import { CURRENCIES_CACHE_TAG } from "@/server/currency";
import { isDemoMode } from "@/server/env";
import { BRAND_CACHE_TAG } from "@/server/settings/brand";

/**
 * Called by .github/workflows/demo-reset.yml right after the demo's Neon branch is reset
 * to its clean parent. The database already holds the clean store; this drops the
 * cached catalog, content, brand and currencies so visitors don't keep seeing the
 * changes the reset undid. `expire: 0` makes the next visit fetch fresh data instead of
 * being served the stale copy. Only available in demo mode.
 */
export async function POST(request: Request) {
  if (!isDemoMode()) return new Response("Not found", { status: 404 });
  const rejected = rejectUnauthorizedCron(request);
  if (rejected) return rejected;
  const tags = [CATALOG_TAG, CONTENT_TAG, BRAND_CACHE_TAG, CURRENCIES_CACHE_TAG];
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: tags });
}

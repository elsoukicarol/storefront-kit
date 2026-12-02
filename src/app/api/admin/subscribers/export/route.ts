import { toCsv } from "@/lib/csv/csv";
import { exportSubscribers } from "@/server/admin/customers/queries";
import { guardAdminRequest } from "@/server/admin/http";
import { audit } from "@/server/audit/log";

/** Newsletter subscribers who haven't unsubscribed, as CSV. */
export async function GET(request: Request) {
  const guard = await guardAdminRequest(request, "customers.export");
  if ("response" in guard) return guard.response;
  const q = new URL(request.url).searchParams.get("q")?.slice(0, 100) ?? "";
  const rows = await exportSubscribers(q);
  const csv = toCsv(
    ["email", "subscribed_at", "source"],
    rows.map((r) => [r.email, r.subscribedAt.toISOString().slice(0, 10), r.source]),
  );
  await audit(guard.user, {
    action: "subscriber.export",
    entityType: "customer",
    summary: `Exported ${rows.length} newsletter subscribers`,
  });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="subscribers-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

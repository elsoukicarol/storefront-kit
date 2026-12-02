import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageHeader, Panel, ToneBadge } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { emailKeySlug } from "@/lib/email/templates";
import { listEmailTemplates } from "@/server/admin/content/emails";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Email templates" };

async function Templates() {
  await requirePermission("content.manage", "/admin/content/emails");
  const templates = await listEmailTemplates();
  return (
    <Panel>
      <ul className="divide-y text-sm">
        {templates.map((t) => (
          <li key={t.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <Link
                href={`/admin/content/emails/${emailKeySlug(t.key)}`}
                className="font-medium hover:underline"
              >
                {t.label}
              </Link>
              <p className="text-muted-foreground">{t.description}</p>
            </div>
            {!t.isEnabled && <ToneBadge tone="muted">Off</ToneBadge>}
            <ToneBadge tone={t.customized ? "default" : "muted"}>
              {t.customized ? "Edited" : "Default wording"}
            </ToneBadge>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export default function EmailTemplatesPage() {
  return (
    <>
      <AdminPageHeader
        title="Email templates"
        description="The wording of the emails your customers get. Your logo and colors are added automatically."
      />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Templates />
      </Suspense>
    </>
  );
}

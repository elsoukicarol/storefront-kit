import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EmailTemplateEditor } from "@/components/admin/content/email-template-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { EMAIL_TEMPLATES, emailKeyFromSlug } from "@/lib/email/templates";
import { requirePermission } from "@/server/auth/session";
import { getEmailTemplate } from "@/server/email/templates";

export const metadata: Metadata = { title: "Email template" };

async function EditTemplate({ params }: PageProps<"/admin/content/emails/[key]">) {
  const { key: slug } = await params;
  await requirePermission("content.manage", `/admin/content/emails/${slug}`);
  const key = emailKeyFromSlug(slug);
  if (!key) notFound();
  const { customized, ...template } = await getEmailTemplate(key);
  return (
    <>
      <AdminPageHeader
        title={EMAIL_TEMPLATES[key].label}
        back={{ href: "/admin/content/emails", label: "Email templates" }}
      />
      <EmailTemplateEditor
        key={JSON.stringify(template)}
        templateKey={key}
        initial={template}
        customized={customized}
      />
    </>
  );
}

export default function EmailTemplatePage(props: PageProps<"/admin/content/emails/[key]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <EditTemplate {...props} />
    </Suspense>
  );
}

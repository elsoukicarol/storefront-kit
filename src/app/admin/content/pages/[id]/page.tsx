import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageEditor } from "@/components/admin/content/page-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { getAdminPage } from "@/server/admin/content/service";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Page" };

async function EditPage({ params }: PageProps<"/admin/content/pages/[id]">) {
  const { id } = await params;
  await requirePermission("content.manage", `/admin/content/pages/${id}`);
  const page = await getAdminPage(id);
  if (!page) notFound();
  return (
    <>
      <AdminPageHeader title={page.title} back={{ href: "/admin/content/pages", label: "Pages" }} />
      <PageEditor
        key={page.updatedAt.toISOString()}
        initial={{
          id: page.id,
          title: page.title,
          slug: page.slug,
          contentHtml: page.contentHtml,
          seoTitle: page.seoTitle ?? "",
          seoDescription: page.seoDescription ?? "",
          isPublished: page.isPublished,
        }}
      />
    </>
  );
}

export default function PageEditPage(props: PageProps<"/admin/content/pages/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <EditPage {...props} />
    </Suspense>
  );
}

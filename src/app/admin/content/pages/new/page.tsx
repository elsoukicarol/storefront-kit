import type { Metadata } from "next";
import { Suspense } from "react";

import { FreshForm } from "@/components/admin/fresh-form";
import { PageEditor } from "@/components/admin/content/page-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Add page" };

async function NewPage() {
  await requirePermission("content.manage", "/admin/content/pages/new");
  return (
    <FreshForm>
      <PageEditor
        initial={{
          id: null,
          title: "",
          slug: "",
          contentHtml: "",
          seoTitle: "",
          seoDescription: "",
          isPublished: true,
        }}
      />
    </FreshForm>
  );
}

export default function NewPagePage() {
  return (
    <>
      <AdminPageHeader title="Add page" back={{ href: "/admin/content/pages", label: "Pages" }} />
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <NewPage />
      </Suspense>
    </>
  );
}

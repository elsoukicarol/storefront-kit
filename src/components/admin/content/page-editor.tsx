"use client";

import { ExternalLinkIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useResetForm } from "@/components/admin/fresh-form";
import { Field } from "@/components/admin/form-fields";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { Panel } from "@/components/admin/page";
import { RichTextEditor } from "@/components/admin/products/editor/rich-text-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { slugify } from "@/lib/content/admin";
import { deletePageAction, savePageAction } from "@/server/actions/admin/content";

export type PageFormValue = {
  id: string | null;
  title: string;
  slug: string;
  contentHtml: string;
  seoTitle: string;
  seoDescription: string;
  isPublished: boolean;
};

export function PageEditor({ initial }: { initial: PageFormValue }) {
  const router = useRouter();
  const resetForm = useResetForm();
  const contentLabel = useId();
  const [p, setP] = useState(initial);
  // New pages follow the title until the handle is edited by hand.
  const [slugTouched, setSlugTouched] = useState(initial.id !== null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof PageFormValue>(key: K, value: PageFormValue[K]) =>
    setP((prev) => ({ ...prev, [key]: value }));

  function save() {
    startTransition(async () => {
      const r = await savePageAction(p);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(p.id ? "Page saved." : "Page created.");
      if (!p.id) {
        startTransition(() => {
          resetForm();
          router.push(`/admin/content/pages/${r.data.id}`);
        });
      }
    });
  }

  return (
    <form
      className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-6">
        <Panel title="Page">
          <div className="grid gap-4 p-4">
            <Field label="Title" error={errors.title}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  value={p.title}
                  maxLength={120}
                  onChange={(e) => {
                    const title = e.target.value;
                    setP((prev) => ({
                      ...prev,
                      title,
                      slug: slugTouched ? prev.slug : slugify(title),
                    }));
                  }}
                  aria-invalid={!!errors.title}
                />
              )}
            </Field>
            <div className="grid gap-1.5">
              <span id={contentLabel} className="text-sm font-medium">
                Content
              </span>
              <RichTextEditor
                value={p.contentHtml}
                onChange={(html) => set("contentHtml", html)}
                labelledBy={contentLabel}
              />
              {errors.contentHtml && (
                <p className="text-sm text-destructive">{errors.contentHtml}</p>
              )}
            </div>
          </div>
        </Panel>

        <Panel
          title="Search engine listing"
          description="Leave blank to use the page title and the start of the content."
        >
          <div className="grid gap-4 p-4">
            <Field label="Page title for search" error={errors.seoTitle}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  value={p.seoTitle}
                  maxLength={70}
                  placeholder={p.title}
                  onChange={(e) => set("seoTitle", e.target.value)}
                  aria-invalid={!!errors.seoTitle}
                />
              )}
            </Field>
            <Field label="Description" error={errors.seoDescription}>
              {(id, describedBy) => (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  rows={3}
                  value={p.seoDescription}
                  maxLength={160}
                  onChange={(e) => set("seoDescription", e.target.value)}
                  aria-invalid={!!errors.seoDescription}
                />
              )}
            </Field>
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 lg:sticky lg:top-4">
        <Panel title="Visibility">
          <div className="grid gap-4 p-4">
            <Checkbox checked={p.isPublished} onChange={(v) => set("isPublished", v)}>
              Published (unpublished pages show “not found” to shoppers)
            </Checkbox>
            <Field label="URL handle" error={errors.slug}>
              {(id, describedBy) => (
                <div className="flex items-center gap-1 text-sm">
                  <span className="text-muted-foreground">/pages/</span>
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    value={p.slug}
                    maxLength={80}
                    className="font-mono"
                    onChange={(e) => {
                      setSlugTouched(true);
                      set("slug", e.target.value.toLowerCase());
                    }}
                    aria-invalid={!!errors.slug}
                  />
                </div>
              )}
            </Field>
            {initial.id && initial.isPublished && (
              <a
                href={`/pages/${initial.slug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sm underline-offset-2 hover:underline"
              >
                View on store <ExternalLinkIcon className="size-3.5" aria-hidden />
              </a>
            )}
            {initial.id && p.slug !== initial.slug && (
              <p className="text-sm text-muted-foreground">
                Links in your menus still point to /pages/{initial.slug}. Update them in Navigation.
              </p>
            )}
          </div>
        </Panel>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : p.id ? "Save page" : "Create page"}
          </Button>
          {p.id && (
            <ConfirmDialog
              trigger={
                <Button type="button" variant="outline" disabled={pending}>
                  <Trash2Icon /> Delete
                </Button>
              }
              title="Delete this page?"
              description="Its address will show “not found”. Menu links to it stay until you remove them. To hide it for now, unpublish it instead."
              confirmLabel="Delete page"
              onConfirm={async () => {
                const r = await deletePageAction(p.id!);
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success("Page deleted.");
                router.push("/admin/content/pages");
              }}
            />
          )}
        </div>
      </div>
    </form>
  );
}

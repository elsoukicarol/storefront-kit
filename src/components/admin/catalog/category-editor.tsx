"use client";

import { ExternalLinkIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useResetForm } from "@/components/admin/fresh-form";
import { ImageField } from "@/components/admin/content/image-field";
import { Field, SELECT } from "@/components/admin/form-fields";
import { Panel } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { slugify } from "@/lib/content/admin";
import { deleteCategoryAction, saveCategoryAction } from "@/server/actions/admin/catalog";

export type CategoryFormValue = {
  id: string | null;
  name: string;
  slug: string;
  parentId: string | null;
  description: string;
  imageUrl: string | null;
  seoTitle: string;
  seoDescription: string;
};

export type ParentOption = { id: string; name: string; depth: number };

export function CategoryEditor({
  initial,
  parents,
  storePath,
  productCount,
  childCount,
}: {
  initial: CategoryFormValue;
  /** Categories it may sit under (itself and its subcategories already left out). */
  parents: ParentOption[];
  /** "/categories/home/kitchen" for a saved category. */
  storePath: string | null;
  productCount: number;
  childCount: number;
}) {
  const router = useRouter();
  const resetForm = useResetForm();
  const [c, setC] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(initial.id !== null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof CategoryFormValue>(key: K, value: CategoryFormValue[K]) =>
    setC((prev) => ({ ...prev, [key]: value }));

  function save() {
    startTransition(async () => {
      const r = await saveCategoryAction(c);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(
        c.id ? "Category saved." : "Category created.",
        r.data.renamedRules > 0
          ? {
              description: `Updated ${r.data.renamedRules} automatic collection rule(s) to the new handle.`,
            }
          : undefined,
      );
      if (!c.id) {
        startTransition(() => {
          resetForm();
          router.push(`/admin/categories/${r.data.id}`);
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
        <Panel title="Category">
          <div className="grid gap-4 p-4">
            <Field label="Name" error={errors.name}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  value={c.name}
                  maxLength={80}
                  onChange={(e) => {
                    const name = e.target.value;
                    setC((prev) => ({
                      ...prev,
                      name,
                      slug: slugTouched ? prev.slug : slugify(name),
                    }));
                  }}
                  aria-invalid={!!errors.name}
                />
              )}
            </Field>
            <Field label="Parent category" error={errors.parentId}>
              {(id, describedBy) => (
                <select
                  id={id}
                  aria-describedby={describedBy}
                  className={SELECT}
                  value={c.parentId ?? ""}
                  onChange={(e) => set("parentId", e.target.value || null)}
                  aria-invalid={!!errors.parentId}
                >
                  <option value="">None (top level)</option>
                  {parents.map((p) => (
                    <option key={p.id} value={p.id}>
                      {`${"— ".repeat(p.depth)}${p.name}`}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Description (optional)" error={errors.description}>
              {(id, describedBy) => (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  rows={3}
                  maxLength={2000}
                  value={c.description}
                  onChange={(e) => set("description", e.target.value)}
                />
              )}
            </Field>
            <ImageField
              label="Image"
              help="Shown on the home page's “Shop by category” tiles. Square images work best."
              value={c.imageUrl}
              onChange={(url) => set("imageUrl", url)}
              previewClassName="aspect-square w-40 object-cover"
              error={errors.imageUrl}
            />
          </div>
        </Panel>

        <Panel
          title="Search engine listing"
          description="Leave blank to use the name and description."
        >
          <div className="grid gap-4 p-4">
            <Field label="Page title for search" error={errors.seoTitle}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  value={c.seoTitle}
                  maxLength={70}
                  placeholder={c.name}
                  onChange={(e) => set("seoTitle", e.target.value)}
                />
              )}
            </Field>
            <Field label="Description for search" error={errors.seoDescription}>
              {(id, describedBy) => (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  rows={2}
                  maxLength={160}
                  value={c.seoDescription}
                  onChange={(e) => set("seoDescription", e.target.value)}
                />
              )}
            </Field>
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 lg:sticky lg:top-4">
        <Panel title="Address">
          <div className="grid gap-3 p-4">
            <Field label="URL handle" error={errors.slug}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  value={c.slug}
                  maxLength={80}
                  className="font-mono"
                  onChange={(e) => {
                    setSlugTouched(true);
                    set("slug", e.target.value.toLowerCase());
                  }}
                  aria-invalid={!!errors.slug}
                />
              )}
            </Field>
            <p className="text-sm text-muted-foreground">
              The address includes the parent categories, e.g. /categories/home/kitchen.
            </p>
            {storePath && (
              <a
                href={storePath}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sm underline-offset-2 hover:underline"
              >
                View on store <ExternalLinkIcon className="size-3.5" aria-hidden />
              </a>
            )}
            {initial.id && (c.slug !== initial.slug || c.parentId !== initial.parentId) && (
              <p className="text-sm text-muted-foreground">
                The address will change. Update any menu links to it in Navigation.
              </p>
            )}
          </div>
        </Panel>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : c.id ? "Save category" : "Create category"}
          </Button>
          {c.id && (
            <ConfirmDialog
              trigger={
                <Button type="button" variant="outline" disabled={pending}>
                  <Trash2Icon /> Delete
                </Button>
              }
              title="Delete this category?"
              description={
                productCount + childCount === 0
                  ? "It has no products or subcategories."
                  : `${productCount} product${productCount === 1 ? "" : "s"} will have no category (they stay in your catalog)${
                      childCount
                        ? `, and ${childCount} subcategor${childCount === 1 ? "y moves" : "ies move"} up a level`
                        : ""
                    }.`
              }
              confirmLabel="Delete category"
              onConfirm={async () => {
                const r = await deleteCategoryAction(c.id!);
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success("Category deleted.");
                router.push("/admin/categories");
              }}
            />
          )}
        </div>
      </div>
    </form>
  );
}

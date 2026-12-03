"use client";

import { CopyIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { cn } from "cn";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useResetForm } from "@/components/admin/fresh-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { parseTags, type ProductStatusValue } from "@/lib/products/editor";
import type { OptionInput, VariantDraft } from "@/lib/products/variants";
import { slugify } from "@/lib/text/slug";
import {
  deleteProductsAction,
  duplicateProductAction,
  saveProductAction,
} from "@/server/actions/admin/products";

import { MediaManager, type MediaItem } from "./media-manager";
import { RichTextEditor } from "./rich-text-editor";
import { VariantsEditor } from "./variants-editor";

export type EditorInitial = {
  id: string | null;
  title: string;
  slug: string;
  descriptionHtml: string;
  status: ProductStatusValue;
  publishAt: string | null;
  categoryId: string | null;
  collectionIds: string[];
  tags: string[];
  seoTitle: string;
  seoDescription: string;
  lowStockThreshold: number;
  allowBackorder: boolean;
  options: OptionInput[];
  variants: VariantDraft[];
  images: MediaItem[];
};

type FormState = Omit<EditorInitial, "tags" | "publishAt"> & { tags: string; publishAt: string };

/** ISO → value for <input type="datetime-local"> in the admin's own time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toState(initial: EditorInitial): FormState {
  return { ...initial, tags: initial.tags.join(", "), publishAt: toLocalInput(initial.publishAt) };
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function ProductEditor({
  initial,
  categories,
  collections,
  currency,
  siteUrl,
  can,
  aside,
}: {
  initial: EditorInitial;
  categories: { id: string; label: string; depth: number }[];
  collections: { id: string; title: string }[];
  currency: string;
  siteUrl: string;
  can: { delete: boolean };
  /** Extra sidebar content rendered on the server (activity, sales). */
  aside?: React.ReactNode;
}) {
  const router = useRouter();
  const resetForm = useResetForm();
  const ids = useId();
  const isNew = initial.id === null;
  const [state, setState] = useState<FormState>(() => toState(initial));
  const [saved, setSaved] = useState(() => JSON.stringify(toState(initial)));
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const dirty = useMemo(() => JSON.stringify(state) !== saved, [state, saved]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setState((s) => ({ ...s, [key]: value }));

  // Warn before leaving with unsaved changes: tab close/reload and in-app links.
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.("a[href]");
      if (!a || a.getAttribute("target") === "_blank" || a.hasAttribute("download")) return;
      if (!window.confirm("You have unsaved changes. Leave this page without saving?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const save = () => {
    setErrors({});
    startTransition(async () => {
      const result = await saveProductAction({
        ...(state.id ? { id: state.id } : {}),
        title: state.title,
        slug: state.slug,
        descriptionHtml: state.descriptionHtml,
        status: state.status,
        publishAt: state.publishAt ? new Date(state.publishAt).toISOString() : null,
        categoryId: state.categoryId,
        collectionIds: state.collectionIds,
        tags: parseTags(state.tags),
        seoTitle: state.seoTitle,
        seoDescription: state.seoDescription,
        lowStockThreshold: state.lowStockThreshold,
        allowBackorder: state.allowBackorder,
        options: state.options,
        variants: state.variants,
        images: state.images.map((i) => ({ mediaId: i.mediaId, alt: i.alt })),
      });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setSaved(JSON.stringify(state)); // so navigating away doesn't warn
      toast.success(isNew ? "Product created." : "Product saved.");
      if (isNew) {
        startTransition(() => {
          resetForm();
          router.replace(`/admin/products/${result.data.id}`);
        });
      } else router.refresh(); // reload ids of new variants, fresh stock
    });
  };

  const e = (key: string) => errors[key];
  const seoTitle = state.seoTitle || state.title || "Product title";
  const seoDescription =
    state.seoDescription ||
    stripHtml(state.descriptionHtml).slice(0, 160) ||
    "Add a description to show it in search results.";

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
      className="grid gap-6"
      noValidate
    >
      <div
        className={cn(
          "sticky top-14 z-20 -mx-4 flex flex-wrap items-center justify-between gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6",
        )}
      >
        <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight">
          {isNew ? "Add product" : state.title || "Untitled product"}
        </h1>
        <div className="flex items-center gap-2">
          {dirty && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
          {!isNew && state.status === "ACTIVE" && (
            <Button asChild variant="ghost" size="sm">
              <a href={`${siteUrl}/products/${initial.slug}`} target="_blank" rel="noreferrer">
                <ExternalLinkIcon /> View
              </a>
            </Button>
          )}
          {dirty && !isNew && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setState(JSON.parse(saved) as FormState)}
              disabled={pending}
            >
              Discard
            </Button>
          )}
          <Button type="submit" disabled={pending || (!dirty && !isNew)}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 gap-6">
          <Section title="Details">
            <Field label="Title" htmlFor={`${ids}-title`} error={e("title")}>
              <Input
                id={`${ids}-title`}
                value={state.title}
                maxLength={200}
                required
                aria-invalid={e("title") ? true : undefined}
                aria-describedby={e("title") ? `${ids}-title-error` : undefined}
                onChange={(ev) => {
                  const title = ev.target.value;
                  setState((s) => ({
                    ...s,
                    title,
                    ...(slugTouched ? {} : { slug: slugify(title) }),
                  }));
                }}
              />
            </Field>
            <div className="grid gap-1.5">
              <span id={`${ids}-description`} className="text-sm font-medium">
                Description
              </span>
              <RichTextEditor
                labelledBy={`${ids}-description`}
                value={state.descriptionHtml}
                onChange={(html) => set("descriptionHtml", html)}
              />
              {e("descriptionHtml") && (
                <p className="text-sm text-destructive">{e("descriptionHtml")}</p>
              )}
            </div>
          </Section>

          <Section title="Images" description="The first image is the main one. Drag to reorder.">
            <MediaManager
              images={state.images}
              productTitle={state.title}
              onChange={(images) =>
                setState((s) => ({
                  ...s,
                  images,
                  // A variant pointing at a removed image falls back to the main image.
                  variants: s.variants.map((v) =>
                    v.imageMediaId && !images.some((i) => i.mediaId === v.imageMediaId)
                      ? { ...v, imageMediaId: null }
                      : v,
                  ),
                }))
              }
              onAppend={(added) => setState((s) => ({ ...s, images: [...s.images, ...added] }))}
            />
            {e("images") && <p className="text-sm text-destructive">{e("images")}</p>}
          </Section>

          <Section title="Variants and pricing">
            <VariantsEditor
              options={state.options}
              variants={state.variants}
              onChange={(options, variants) => setState((s) => ({ ...s, options, variants }))}
              images={state.images}
              currency={currency}
              errors={errors}
              isNew={isNew}
            />
          </Section>

          <Section title="Search engine listing">
            <div
              className="rounded-md border bg-muted/30 p-3 text-sm"
              aria-label="Search result preview"
            >
              <p className="truncate text-xs text-muted-foreground">
                {siteUrl.replace(/^https?:\/\//, "")}/products/{state.slug || "…"}
              </p>
              <p className="truncate text-base text-primary-text">{seoTitle}</p>
              <p className="line-clamp-2 text-muted-foreground">{seoDescription}</p>
            </div>
            <Field
              label="Page title"
              htmlFor={`${ids}-seo-title`}
              hint={`${state.seoTitle.length}/70. Leave empty to use the product title.`}
              error={e("seoTitle")}
            >
              <Input
                id={`${ids}-seo-title`}
                value={state.seoTitle}
                maxLength={70}
                onChange={(ev) => set("seoTitle", ev.target.value)}
              />
            </Field>
            <Field
              label="Meta description"
              htmlFor={`${ids}-seo-desc`}
              hint={`${state.seoDescription.length}/160. Leave empty to use the start of the description.`}
              error={e("seoDescription")}
            >
              <Textarea
                id={`${ids}-seo-desc`}
                value={state.seoDescription}
                maxLength={160}
                rows={3}
                onChange={(ev) => set("seoDescription", ev.target.value)}
              />
            </Field>
            <Field
              label="URL handle"
              htmlFor={`${ids}-slug`}
              hint="Lowercase letters, numbers and hyphens. Changing it breaks old links."
              error={e("slug")}
            >
              <div className="flex items-center rounded-md border border-input focus-within:ring-2 focus-within:ring-ring/50">
                <span className="pl-3 text-sm text-muted-foreground">/products/</span>
                <input
                  id={`${ids}-slug`}
                  value={state.slug}
                  maxLength={80}
                  aria-invalid={e("slug") ? true : undefined}
                  aria-describedby={e("slug") ? `${ids}-slug-error` : undefined}
                  onChange={(ev) => {
                    setSlugTouched(true);
                    set("slug", ev.target.value.toLowerCase().replace(/\s+/g, "-"));
                  }}
                  className="h-9 min-w-0 flex-1 bg-transparent px-1 text-sm outline-none"
                />
              </div>
            </Field>
          </Section>
        </div>

        <div className="grid content-start gap-6">
          <Section title="Status">
            <Field label="Visibility" htmlFor={`${ids}-status`}>
              <select
                id={`${ids}-status`}
                value={state.status}
                onChange={(ev) => set("status", ev.target.value as ProductStatusValue)}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="DRAFT">Draft (hidden)</option>
                <option value="ACTIVE">Active (in the store)</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </Field>
            {state.status === "ACTIVE" && (
              <Field
                label="Publish on"
                htmlFor={`${ids}-publish`}
                hint="Optional. Leave empty to publish now."
                error={e("publishAt")}
              >
                <Input
                  id={`${ids}-publish`}
                  type="datetime-local"
                  value={state.publishAt}
                  onChange={(ev) => set("publishAt", ev.target.value)}
                />
              </Field>
            )}
          </Section>

          <Section title="Organization">
            <Field label="Category" htmlFor={`${ids}-category`} error={e("categoryId")}>
              <select
                id={`${ids}-category`}
                value={state.categoryId ?? ""}
                onChange={(ev) => set("categoryId", ev.target.value || null)}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {"  ".repeat(c.depth)}
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            {collections.length > 0 && (
              <fieldset className="grid gap-1.5">
                <legend className="mb-1.5 text-sm font-medium">Collections</legend>
                <div className="grid max-h-44 gap-1.5 overflow-y-auto">
                  {collections.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={state.collectionIds.includes(c.id)}
                        onChange={(ev) =>
                          set(
                            "collectionIds",
                            ev.target.checked
                              ? [...state.collectionIds, c.id]
                              : state.collectionIds.filter((id) => id !== c.id),
                          )
                        }
                      />
                      {c.title}
                    </label>
                  ))}
                </div>
                {e("collectionIds") && (
                  <p className="text-sm text-destructive">{e("collectionIds")}</p>
                )}
              </fieldset>
            )}
            <Field
              label="Tags"
              htmlFor={`${ids}-tags`}
              hint="Separate with commas."
              error={e("tags")}
            >
              <Input
                id={`${ids}-tags`}
                value={state.tags}
                onChange={(ev) => set("tags", ev.target.value)}
                placeholder="linen, summer"
              />
            </Field>
          </Section>

          <Section title="Inventory">
            <Field
              label="Low-stock alert at"
              htmlFor={`${ids}-threshold`}
              hint="Variants at or below this quantity are flagged."
              error={e("lowStockThreshold")}
            >
              <Input
                id={`${ids}-threshold`}
                type="number"
                min={0}
                step={1}
                value={state.lowStockThreshold}
                onChange={(ev) =>
                  set("lowStockThreshold", Math.max(0, Math.round(Number(ev.target.value) || 0)))
                }
              />
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={state.allowBackorder}
                onChange={(ev) => set("allowBackorder", ev.target.checked)}
              />
              <span>
                Keep selling when out of stock
                <span className="block text-xs text-muted-foreground">
                  Orders can push stock below zero (backorders).
                </span>
              </span>
            </label>
          </Section>

          {!isNew && (
            <Section title="Actions">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await duplicateProductAction(initial.id!);
                      if (result.ok) {
                        toast.success("Copy created as a draft.");
                        router.push(`/admin/products/${result.data.id}`);
                      } else toast.error(result.error);
                    })
                  }
                >
                  <CopyIcon /> Duplicate
                </Button>
                {can.delete && (
                  <ConfirmDialog
                    trigger={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-destructive"
                      >
                        <Trash2Icon /> Delete
                      </Button>
                    }
                    title={`Delete ${initial.title}?`}
                    description="This can't be undone. Past orders keep their details. To hide the product but keep it, set it to Archived instead."
                    confirmLabel="Delete product"
                    onConfirm={async () => {
                      const result = await deleteProductsAction([initial.id!]);
                      if (result.ok) {
                        setSaved(JSON.stringify(state));
                        toast.success("Product deleted.");
                        router.push("/admin/products");
                      } else toast.error(result.error);
                    }}
                  />
                )}
              </div>
            </Section>
          )}
          {aside}
        </div>
      </div>
    </form>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-4 rounded-lg border bg-background p-4">
      <div>
        <h2 className="font-medium">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

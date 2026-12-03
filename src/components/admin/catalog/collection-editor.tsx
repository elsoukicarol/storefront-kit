"use client";

import { ExternalLinkIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useResetForm } from "@/components/admin/fresh-form";
import { ImageField } from "@/components/admin/content/image-field";
import { Field, SearchPicker, SELECT, useErrorIds } from "@/components/admin/form-fields";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { Panel, StatusBadge } from "@/components/admin/page";
import { MoneyInput } from "@/components/admin/products/editor/money-input";
import { ReorderList } from "@/components/admin/reorder-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  COLLECTION_SORT_LABEL,
  COLLECTION_SORTS,
  type CollectionSortValue,
} from "@/lib/catalog/admin";
import type { CollectionRules, RuleCondition } from "@/lib/catalog/collection-rules";
import { slugify } from "@/lib/content/admin";
import {
  deleteCollectionAction,
  previewCollectionRulesAction,
  saveCollectionAction,
  searchCollectionProductsAction,
} from "@/server/actions/admin/catalog";

export type CollectionProduct = {
  id: string;
  title: string;
  status: string;
  imageUrl: string | null;
};

export type CollectionFormValue = {
  id: string | null;
  title: string;
  slug: string;
  description: string;
  imageUrl: string | null;
  seoTitle: string;
  seoDescription: string;
  isPublished: boolean;
  showOnHome: boolean;
  type: "MANUAL" | "AUTOMATIC";
  sortOrder: CollectionSortValue;
  products: CollectionProduct[];
  rules: CollectionRules;
};

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Active",
  DRAFT: "Draft",
  ARCHIVED: "Archived",
};

function defaultCondition(
  field: RuleCondition["field"],
  categories: { slug: string }[],
): RuleCondition {
  switch (field) {
    case "tag":
      return { field, op: "equals", value: "" };
    case "price":
      return { field, op: "lt", value: 5000 };
    case "category":
      return { field, op: "equals", value: categories[0]?.slug ?? "" };
  }
}

function ProductLabel({ p }: { p: CollectionProduct }) {
  return (
    <span className="flex items-center gap-2">
      {p.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail
        <img src={p.imageUrl} alt="" className="size-8 shrink-0 rounded object-cover" />
      ) : (
        <span className="size-8 shrink-0 rounded bg-muted" />
      )}
      <span className="truncate">{p.title}</span>
      {p.status !== "ACTIVE" && <StatusBadge label={STATUS_LABEL[p.status] ?? p.status} />}
    </span>
  );
}

function RulesBuilder({
  rules,
  onChange,
  categories,
  currency,
  errors,
}: {
  rules: CollectionRules;
  onChange: (rules: CollectionRules) => void;
  categories: { slug: string; name: string; depth: number }[];
  currency: string;
  errors: Record<string, string>;
}) {
  const matchId = useId();
  const errorId = useErrorIds();
  const setCondition = (i: number, c: RuleCondition) =>
    onChange({ ...rules, conditions: rules.conditions.map((x, j) => (j === i ? c : x)) });

  return (
    <div className="grid gap-3">
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <legend className="mb-1 font-medium">Products must match</legend>
        {(
          [
            ["all", "all conditions"],
            ["any", "any condition"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex items-center gap-2">
            <input
              type="radio"
              name={matchId}
              className="accent-primary"
              checked={rules.match === value}
              onChange={() => onChange({ ...rules, match: value })}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <ol aria-label="Conditions" className="grid gap-2">
        {rules.conditions.map((c, i) => {
          const n = i + 1;
          const error = errors[`rules.conditions.${i}.value`];
          return (
            <li key={i} className="grid gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Condition ${n}: field`}
                  className={`${SELECT} w-36`}
                  value={c.field}
                  onChange={(e) =>
                    setCondition(
                      i,
                      defaultCondition(e.target.value as RuleCondition["field"], categories),
                    )
                  }
                >
                  <option value="tag">Product tag</option>
                  <option value="price">Price</option>
                  <option value="category">Category</option>
                </select>
                <select
                  aria-label={`Condition ${n}: comparison`}
                  className={`${SELECT} w-40`}
                  value={c.op}
                  onChange={(e) => setCondition(i, { ...c, op: e.target.value } as RuleCondition)}
                >
                  {c.field === "price" ? (
                    <>
                      <option value="lt">is less than</option>
                      <option value="gt">is more than</option>
                    </>
                  ) : c.field === "category" ? (
                    <>
                      <option value="equals">is in</option>
                      <option value="not_equals">is not in</option>
                    </>
                  ) : (
                    <>
                      <option value="equals">is</option>
                      <option value="not_equals">is not</option>
                    </>
                  )}
                </select>
                <div className="min-w-40 flex-1">
                  {c.field === "tag" ? (
                    <Input
                      aria-label={`Condition ${n}: tag`}
                      value={c.value}
                      placeholder="e.g. summer"
                      onChange={(e) => setCondition(i, { ...c, value: e.target.value })}
                      aria-invalid={!!error}
                      aria-describedby={error ? errorId(`rules.conditions.${i}.value`) : undefined}
                    />
                  ) : c.field === "price" ? (
                    <MoneyInput
                      aria-label={`Condition ${n}: price (${currency})`}
                      currency={currency}
                      value={c.value}
                      onChange={(cents) => setCondition(i, { ...c, value: cents ?? 0 })}
                    />
                  ) : (
                    <select
                      aria-label={`Condition ${n}: category`}
                      className={SELECT}
                      value={c.value}
                      onChange={(e) => setCondition(i, { ...c, value: e.target.value })}
                    >
                      {categories.map((cat) => (
                        <option key={cat.slug} value={cat.slug}>
                          {`${"— ".repeat(cat.depth)}${cat.name}`}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove condition ${n}`}
                  disabled={rules.conditions.length === 1}
                  onClick={() =>
                    onChange({ ...rules, conditions: rules.conditions.filter((_, j) => j !== i) })
                  }
                >
                  <XIcon />
                </Button>
              </div>
              {error && (
                <p id={errorId(`rules.conditions.${i}.value`)} className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rules.conditions.length >= 20}
          onClick={() =>
            onChange({
              ...rules,
              conditions: [...rules.conditions, defaultCondition("tag", categories)],
            })
          }
        >
          <PlusIcon /> Add condition
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        A category includes its subcategories. Prices are the lowest variant price, in {currency}.
      </p>
    </div>
  );
}

type Preview = {
  total: number;
  visible: number;
  sample: { id: string; title: string; status: string }[];
};

function RulesPreview({ rules }: { rules: CollectionRules }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const r = await previewCollectionRulesAction(rules);
      if (cancelled) return;
      setInvalid(!r.ok);
      if (r.ok) setPreview(r.data);
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [rules]);

  return (
    <div role="status" className="rounded-md border p-3 text-sm">
      {invalid ? (
        <p className="text-muted-foreground">Finish the conditions to see which products match.</p>
      ) : !preview ? (
        <p className="text-muted-foreground">Checking…</p>
      ) : (
        <>
          <p className="font-medium">
            {preview.total} product{preview.total === 1 ? "" : "s"} match
            {preview.visible !== preview.total && (
              <span className="font-normal text-muted-foreground">
                {" "}
                ({preview.visible} visible to shoppers; the rest are drafts or scheduled)
              </span>
            )}
          </p>
          {preview.sample.length > 0 && (
            <ul className="mt-1 text-muted-foreground">
              {preview.sample.map((p) => (
                <li key={p.id}>{p.title}</li>
              ))}
              {preview.total > preview.sample.length && (
                <li>and {preview.total - preview.sample.length} more</li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export function CollectionEditor({
  initial,
  categories,
  currency,
}: {
  initial: CollectionFormValue;
  categories: { slug: string; name: string; depth: number }[];
  currency: string;
}) {
  const router = useRouter();
  const resetForm = useResetForm();
  const typeId = useId();
  const [c, setC] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(initial.id !== null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof CollectionFormValue>(key: K, value: CollectionFormValue[K]) =>
    setC((prev) => ({ ...prev, [key]: value }));

  function save() {
    startTransition(async () => {
      const r = await saveCollectionAction({
        id: c.id,
        title: c.title,
        slug: c.slug,
        description: c.description,
        imageUrl: c.imageUrl,
        seoTitle: c.seoTitle,
        seoDescription: c.seoDescription,
        isPublished: c.isPublished,
        showOnHome: c.showOnHome,
        type: c.type,
        sortOrder: c.sortOrder,
        productIds: c.products.map((p) => p.id),
        rules: c.type === "AUTOMATIC" ? c.rules : null,
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(c.id ? "Collection saved." : "Collection created.");
      if (!c.id) {
        startTransition(() => {
          resetForm();
          router.push(`/admin/collections/${r.data.id}`);
        });
      }
    });
  }

  const losingProducts =
    c.type === "AUTOMATIC" && initial.type === "MANUAL" && initial.products.length > 0;

  return (
    <form
      className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-6">
        <Panel title="Collection">
          <div className="grid gap-4 p-4">
            <Field label="Name" error={errors.title}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  value={c.title}
                  maxLength={120}
                  onChange={(e) => {
                    const title = e.target.value;
                    setC((prev) => ({
                      ...prev,
                      title,
                      slug: slugTouched ? prev.slug : slugify(title),
                    }));
                  }}
                  aria-invalid={!!errors.title}
                />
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
              help="Shown at the top of the collection page."
              value={c.imageUrl}
              onChange={(url) => set("imageUrl", url)}
              error={errors.imageUrl}
            />
          </div>
        </Panel>

        <Panel title="Products">
          <div className="grid gap-4 p-4">
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">How products are added</legend>
              {(
                [
                  ["MANUAL", "Manually", "Pick products and put them in order."],
                  [
                    "AUTOMATIC",
                    "Automatically",
                    "Products that match your conditions are added and removed as they change.",
                  ],
                ] as const
              ).map(([type, label, help]) => (
                <label key={type} className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name={typeId}
                    className="mt-1 accent-primary"
                    checked={c.type === type}
                    onChange={() =>
                      setC((prev) => ({
                        ...prev,
                        type,
                        sortOrder:
                          type === "AUTOMATIC" && prev.sortOrder === "MANUAL"
                            ? "BEST_SELLING"
                            : prev.sortOrder,
                      }))
                    }
                  />
                  <span>
                    <span className="font-medium">{label}</span>
                    <span className="block text-muted-foreground">{help}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {losingProducts && (
              <p role="status" className="text-sm text-destructive">
                Saving replaces the {initial.products.length} hand-picked products with the products
                that match the conditions.
              </p>
            )}

            {c.type === "MANUAL" ? (
              <div className="grid gap-2">
                <SearchPicker<CollectionProduct>
                  label="Add products"
                  placeholder="Search products by title or SKU"
                  keyOf={(p) => p.id}
                  search={async (q) => {
                    const r = await searchCollectionProductsAction(q);
                    return r.ok ? r.data : [];
                  }}
                  render={(p) => <ProductLabel p={p} />}
                  onPick={(p) =>
                    setC((prev) =>
                      prev.products.some((x) => x.id === p.id)
                        ? prev
                        : { ...prev, products: [...prev.products, p] },
                    )
                  }
                />
                {errors.productIds && (
                  <p className="text-sm text-destructive">{errors.productIds}</p>
                )}
                <ReorderList
                  label="Products in this collection"
                  items={c.products}
                  onChange={(products) => set("products", products)}
                  nameOf={(p) => p.title}
                  render={(p) => <ProductLabel p={p} />}
                  onRemove={(p) =>
                    set(
                      "products",
                      c.products.filter((x) => x.id !== p.id),
                    )
                  }
                  empty="No products yet. Search above to add some."
                />
                {c.sortOrder !== "MANUAL" && c.products.length > 1 && (
                  <p className="text-sm text-muted-foreground">
                    The store shows them sorted by “
                    {COLLECTION_SORT_LABEL[c.sortOrder].toLowerCase()}
                    ”. Choose “{COLLECTION_SORT_LABEL.MANUAL.toLowerCase()}” to use this order.
                  </p>
                )}
              </div>
            ) : (
              <>
                <RulesBuilder
                  rules={c.rules}
                  onChange={(rules) => set("rules", rules)}
                  categories={categories}
                  currency={currency}
                  errors={errors}
                />
                <RulesPreview rules={c.rules} />
                {errors.rules && <p className="text-sm text-destructive">{errors.rules}</p>}
              </>
            )}

            <Field label="Sort products by" error={errors.sortOrder}>
              {(id, describedBy) => (
                <select
                  id={id}
                  aria-describedby={describedBy}
                  className={SELECT}
                  value={c.sortOrder}
                  onChange={(e) => set("sortOrder", e.target.value as CollectionSortValue)}
                >
                  {COLLECTION_SORTS.filter((s) => c.type === "MANUAL" || s !== "MANUAL").map(
                    (s) => (
                      <option key={s} value={s}>
                        {COLLECTION_SORT_LABEL[s]}
                      </option>
                    ),
                  )}
                </select>
              )}
            </Field>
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
                  placeholder={c.title}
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
        <Panel title="Visibility">
          <div className="grid gap-4 p-4">
            <Checkbox checked={c.isPublished} onChange={(v) => set("isPublished", v)}>
              Published (hidden collections show “not found” to shoppers)
            </Checkbox>
            <Checkbox checked={c.showOnHome} onChange={(v) => set("showOnHome", v)}>
              Feature on the home page
            </Checkbox>
            <Field label="URL handle" error={errors.slug}>
              {(id, describedBy) => (
                <div className="flex items-center gap-1 text-sm">
                  <span className="text-muted-foreground">/collections/</span>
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
                </div>
              )}
            </Field>
            {initial.id && initial.isPublished && (
              <a
                href={`/collections/${initial.slug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sm underline-offset-2 hover:underline"
              >
                View on store <ExternalLinkIcon className="size-3.5" aria-hidden />
              </a>
            )}
          </div>
        </Panel>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : c.id ? "Save collection" : "Create collection"}
          </Button>
          {c.id && (
            <ConfirmDialog
              trigger={
                <Button type="button" variant="outline" disabled={pending}>
                  <Trash2Icon /> Delete
                </Button>
              }
              title="Delete this collection?"
              description="Its page will show “not found”. The products stay in your catalog. To hide it for now, unpublish it instead."
              confirmLabel="Delete collection"
              onConfirm={async () => {
                const r = await deleteCollectionAction(c.id!);
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success("Collection deleted.");
                router.push("/admin/collections");
              }}
            />
          )}
        </div>
      </div>
    </form>
  );
}

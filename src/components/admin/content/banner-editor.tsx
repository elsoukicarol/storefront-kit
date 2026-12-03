"use client";

import { Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useResetForm } from "@/components/admin/fresh-form";
import { Field, SELECT } from "@/components/admin/form-fields";
import { ImageField } from "@/components/admin/content/image-field";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { Panel } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  BANNER_PLACEMENT_LABEL,
  BANNER_PLACEMENTS,
  type BannerPlacement,
} from "@/lib/content/admin";
import { toDateTimeLocal } from "@/lib/marketing/discounts";
import { deleteBannerAction, saveBannerAction } from "@/server/actions/admin/content";

export type BannerFormValue = {
  id: string | null;
  placement: BannerPlacement;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
};

/** What the banner will look like, drawn with the store's own theme tokens. */
function BannerPreview({ b }: { b: BannerFormValue }) {
  if (b.placement === "promo") {
    return (
      <div className="flex flex-wrap items-center gap-4 rounded-xl bg-primary p-6 text-primary-foreground">
        <div className="min-w-0 flex-1">
          <p className="text-xl font-semibold">{b.title || "Headline"}</p>
          {b.subtitle && <p className="mt-1 text-sm opacity-90">{b.subtitle}</p>}
        </div>
        {b.ctaLabel && (
          <span className="rounded-md bg-background px-4 py-2 text-sm font-medium text-foreground">
            {b.ctaLabel}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="relative flex min-h-64 items-end overflow-hidden rounded-xl bg-secondary text-secondary-foreground">
      {b.imageUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview */}
          <img
            src={b.imageUrl}
            alt=""
            className="absolute inset-0 size-full object-cover object-right"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-secondary via-secondary/85 to-transparent"
            aria-hidden
          />
        </>
      )}
      <div className="relative max-w-md p-6">
        <p className="text-2xl leading-tight font-semibold">{b.title || "Headline"}</p>
        {b.subtitle && <p className="mt-2 text-sm opacity-90">{b.subtitle}</p>}
        {b.ctaLabel && (
          <span className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            {b.ctaLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export function BannerEditor({ initial }: { initial: BannerFormValue }) {
  const router = useRouter();
  const resetForm = useResetForm();
  const [b, setB] = useState(initial);
  const [start, setStart] = useState(toDateTimeLocal(initial.startsAt));
  const [end, setEnd] = useState(toDateTimeLocal(initial.endsAt));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof BannerFormValue>(key: K, value: BannerFormValue[K]) =>
    setB((prev) => ({ ...prev, [key]: value }));

  function save() {
    const startsAt = start ? new Date(start) : null;
    const endsAt = end ? new Date(end) : null;
    startTransition(async () => {
      const r = await saveBannerAction({
        ...b,
        startsAt: startsAt?.toISOString() ?? null,
        endsAt: endsAt?.toISOString() ?? null,
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(b.id ? "Banner saved." : "Banner created.");
      if (!b.id) {
        startTransition(() => {
          resetForm();
          router.push(`/admin/content/banners/${r.data.id}`);
        });
      }
    });
  }

  return (
    <form
      className="grid grid-cols-1 gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Panel title="Preview" description="Roughly how it looks on the home page.">
        <div className="p-4">
          <BannerPreview b={b} />
        </div>
      </Panel>

      <Panel title="Banner">
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Where it shows" className="sm:col-span-2">
            {(id, describedBy) => (
              <select
                id={id}
                aria-describedby={describedBy}
                className={SELECT}
                value={b.placement}
                onChange={(e) => set("placement", e.target.value as BannerPlacement)}
              >
                {BANNER_PLACEMENTS.map((p) => (
                  <option key={p} value={p}>
                    {BANNER_PLACEMENT_LABEL[p]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Headline" error={errors.title} className="sm:col-span-2">
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                value={b.title}
                maxLength={120}
                onChange={(e) => set("title", e.target.value)}
                aria-invalid={!!errors.title}
              />
            )}
          </Field>
          <Field label="Text (optional)" error={errors.subtitle} className="sm:col-span-2">
            {(id, describedBy) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={2}
                value={b.subtitle}
                maxLength={300}
                onChange={(e) => set("subtitle", e.target.value)}
              />
            )}
          </Field>
          <Field label="Button text (optional)" error={errors.ctaLabel}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                value={b.ctaLabel}
                maxLength={40}
                placeholder="Shop now"
                onChange={(e) => set("ctaLabel", e.target.value)}
                aria-invalid={!!errors.ctaLabel}
              />
            )}
          </Field>
          <Field label="Button link" error={errors.ctaHref}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                value={b.ctaHref}
                placeholder="/collections/new-arrivals"
                onChange={(e) => set("ctaHref", e.target.value)}
                aria-invalid={!!errors.ctaHref}
              />
            )}
          </Field>
        </div>
      </Panel>

      {b.placement === "hero" && (
        <Panel title="Image">
          <div className="grid gap-4 p-4">
            <ImageField
              label="Image"
              help="Wide images work best (about 2400 × 1000). The left side sits behind the text."
              value={b.imageUrl}
              onChange={(url) => set("imageUrl", url)}
              error={errors.imageUrl}
            />
          </div>
        </Panel>
      )}

      <Panel title="Schedule">
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Starts (optional)" error={errors.startsAt}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="datetime-local"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            )}
          </Field>
          <Field label="Ends (optional)" error={errors.endsAt}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="datetime-local"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                aria-invalid={!!errors.endsAt}
              />
            )}
          </Field>
          <div className="sm:col-span-2">
            <Checkbox checked={b.isActive} onChange={(v) => set("isActive", v)}>
              Turned on (turn it off to hide it without deleting it)
            </Checkbox>
          </div>
        </div>
      </Panel>

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
        {b.id && (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="outline" disabled={pending}>
                <Trash2Icon /> Delete
              </Button>
            }
            title="Delete this banner?"
            description="It disappears from the store. To hide it for now, turn it off instead."
            confirmLabel="Delete banner"
            onConfirm={async () => {
              const r = await deleteBannerAction(b.id!);
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              toast.success("Banner deleted.");
              router.push("/admin/content/banners");
            }}
          />
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : b.id ? "Save banner" : "Create banner"}
        </Button>
      </div>
    </form>
  );
}

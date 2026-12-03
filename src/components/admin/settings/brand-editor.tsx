"use client";

import {
  AlertTriangleIcon,
  HeartIcon,
  RotateCcwIcon,
  SearchIcon,
  ShoppingBagIcon,
} from "lucide-react";
import { Fragment, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { ImageField } from "@/components/admin/content/image-field";
import { Field, SELECT } from "@/components/admin/form-fields";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { Panel } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FONT_KEYS, FONT_LABELS, type FontKey } from "@/lib/brand/fonts";
import { contrastWarnings, type BrandForm } from "@/lib/brand/overrides";
import type { BrandConfig } from "@/lib/brand/schema";
import { brandToCssVariables } from "@/lib/brand/theme";
import { resetBrandSettingsAction, saveBrandSettingsAction } from "@/server/actions/admin/settings";

const HEX = /^#[0-9a-fA-F]{6}$/;

const COLOR_FIELDS: { key: keyof BrandConfig["colors"]; label: string; help: string }[] = [
  { key: "primary", label: "Primary", help: "Buttons, links, highlights." },
  { key: "secondary", label: "Secondary", help: "Hero and soft panels." },
  { key: "accent", label: "Accent", help: "Small touches: badges, sale tags." },
  { key: "background", label: "Background", help: "The page." },
  { key: "foreground", label: "Text", help: "Body text and the footer." },
  { key: "muted", label: "Muted", help: "Subtle fills: inputs, table rows." },
  { key: "destructive", label: "Error", help: "Errors and destructive buttons." },
];

const SOCIAL_FIELDS: { key: keyof BrandConfig["social"]; label: string }[] = [
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "tiktok", label: "TikTok" },
  { key: "x", label: "X" },
  { key: "youtube", label: "YouTube" },
  { key: "pinterest", label: "Pinterest" },
  { key: "linkedin", label: "LinkedIn" },
];

const FEATURE_FIELDS: { key: keyof BrandConfig["features"]; label: string }[] = [
  { key: "reviews", label: "Product reviews and ratings" },
  { key: "wishlist", label: "Wishlist" },
  { key: "coupons", label: "Discount code field at checkout" },
  { key: "guestCheckout", label: "Guest checkout (no account needed)" },
];

/** A storefront in miniature, painted with the draft theme. */
function Preview({ form, fallback }: { form: BrandForm; fallback: BrandConfig }) {
  // While a hex is half-typed, keep showing the last valid colour.
  const colors = Object.fromEntries(
    Object.entries(form.colors).map(([k, v]) => [
      k,
      HEX.test(v) ? v : fallback.colors[k as keyof BrandConfig["colors"]],
    ]),
  ) as BrandConfig["colors"];
  const draft: BrandConfig = { ...fallback, ...form, colors };
  const style = brandToCssVariables(draft) as React.CSSProperties;
  return (
    <div
      style={style}
      className="overflow-hidden rounded-lg border border-border bg-background font-sans text-foreground"
      aria-label="Live preview"
      role="region"
    >
      {form.announcement.enabled && form.announcement.text && (
        <p className="bg-primary px-3 py-1.5 text-center text-xs text-primary-foreground">
          {form.announcement.text}
        </p>
      )}
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- preview of an uploaded logo */}
        <img src={form.logo.default} alt={form.logo.alt ?? form.name} className="h-6 w-auto" />
        <span className="ml-auto flex gap-3 text-muted-foreground" aria-hidden>
          <SearchIcon className="size-4" />
          <HeartIcon className="size-4" />
          <ShoppingBagIcon className="size-4" />
        </span>
      </div>
      <div className="p-4">
        <div className="rounded-xl bg-secondary p-5 text-secondary-foreground">
          <p className="font-heading text-xl leading-tight font-semibold">
            {form.name || "Store name"}
          </p>
          <p className="mt-1 text-sm opacity-90">{form.tagline}</p>
          <span className="mt-4 inline-block rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
            Shop now
          </span>
        </div>
        <p className="mt-5 font-heading text-lg font-semibold">New arrivals</p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {["Linen Shirt", "Ceramic Mug"].map((name, i) => (
            <div key={name}>
              <div className="relative aspect-square rounded-lg bg-muted">
                {i === 0 && (
                  <span className="absolute top-2 left-2 rounded-sm bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-foreground">
                    Sale
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-sm">{name}</p>
              <p className="text-sm text-muted-foreground">{i === 0 ? "$48.00" : "$22.00"}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-1.5">
          <span className="text-xs text-muted-foreground">Email</span>
          <span className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-muted-foreground">
            you@example.com
          </span>
          <span className="text-xs text-destructive">Enter a valid email address.</span>
        </div>
      </div>
      <div className="bg-foreground px-4 py-3 text-xs text-background">
        {/* eslint-disable-next-line @next/next/no-img-element -- preview of an uploaded logo */}
        <img src={form.logo.inverse ?? form.logo.default} alt="" className="mb-1 h-5 w-auto" />
        <span className="opacity-80">{form.contact.email}</span>
      </div>
    </div>
  );
}

export function BrandEditor({
  initial,
  defaults,
  customized,
}: {
  initial: BrandForm;
  defaults: BrandConfig;
  /** Whether anything is overridden now (enables "reset"). */
  customized: boolean;
}) {
  const [form, setForm] = useState<BrandForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof BrandForm>(key: K, value: BrandForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));
  const setIn = <
    K extends
      "logo" | "colors" | "fonts" | "contact" | "social" | "seo" | "announcement" | "features",
  >(
    key: K,
    patch: Partial<BrandForm[K]>,
  ) => setForm((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  const validColors = Object.values(form.colors).every((c) => HEX.test(c));
  const warnings = validColors ? contrastWarnings(form.colors) : [];

  function setLogo(url: string | null) {
    const next = url ?? defaults.logo.default;
    setForm((prev) => ({
      ...prev,
      // A new logo shouldn't sit next to the template's dark-background variant.
      logo: {
        ...prev.logo,
        default: next,
        inverse:
          prev.logo.inverse === defaults.logo.inverse && next !== defaults.logo.default
            ? next
            : prev.logo.inverse,
        mark:
          prev.logo.mark === defaults.logo.mark && next !== defaults.logo.default
            ? next
            : prev.logo.mark,
      },
    }));
  }

  function save() {
    startTransition(async () => {
      const r = await saveBrandSettingsAction(form);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success("Brand saved. Your store is updated.");
    });
  }

  const text = (
    label: string,
    path: string,
    value: string | undefined,
    onChange: (v: string) => void,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field label={label} error={errors[path]}>
      {(id, describedBy) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!errors[path]}
          {...props}
        />
      )}
    </Field>
  );

  return (
    <form
      className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-6">
        <Panel title="Identity">
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            {text("Store name", "name", form.name, (v) => set("name", v), { maxLength: 60 })}
            {text("Tagline", "tagline", form.tagline, (v) => set("tagline", v), { maxLength: 120 })}
            <div className="sm:col-span-2">
              <ImageField
                label="Logo"
                help="Shown in the header, emails and invoices. A wide PNG or WebP with a transparent background works best."
                value={form.logo.default}
                onChange={setLogo}
                previewClassName="h-16 w-auto p-3"
                error={errors["logo.default"]}
              />
            </div>
            <ImageField
              label="Logo for dark backgrounds"
              help="Used in the footer."
              value={form.logo.inverse ?? null}
              onChange={(url) => setIn("logo", { inverse: url ?? defaults.logo.inverse })}
              previewClassName="h-16 w-auto bg-foreground p-3"
            />
            <ImageField
              label="Square icon"
              help="Small spaces such as the admin and social previews."
              value={form.logo.mark ?? null}
              onChange={(url) => setIn("logo", { mark: url ?? defaults.logo.mark })}
              previewClassName="size-16 object-contain p-2"
            />
            {text(
              "Logo description (for screen readers)",
              "logo.alt",
              form.logo.alt,
              (v) => setIn("logo", { alt: v }),
              { placeholder: form.name },
            )}
          </div>
        </Panel>

        <Panel title="Colors" description="Text colors on top of each one are picked for you.">
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            {COLOR_FIELDS.map((c) => (
              <Field key={c.key} label={c.label} error={errors[`colors.${c.key}`]}>
                {(id, describedBy) => (
                  <div className="grid gap-1">
                    <div className="flex gap-2">
                      <input
                        type="color"
                        aria-label={`${c.label} color picker`}
                        className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-background p-1"
                        value={
                          HEX.test(form.colors[c.key])
                            ? form.colors[c.key]
                            : "#000000" /* brand-literal-ok: the picker needs a value while the hex is half-typed */
                        }
                        onChange={(e) => setIn("colors", { [c.key]: e.target.value })}
                      />
                      <Input
                        id={id}
                        aria-describedby={describedBy}
                        value={form.colors[c.key]}
                        maxLength={7}
                        className="font-mono"
                        spellCheck={false}
                        onChange={(e) => setIn("colors", { [c.key]: e.target.value.trim() })}
                        aria-invalid={!HEX.test(form.colors[c.key]) || !!errors[`colors.${c.key}`]}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">{c.help}</p>
                  </div>
                )}
              </Field>
            ))}
          </div>
          {warnings.length > 0 && (
            <div
              role="status"
              className="mx-4 mb-4 rounded-md border border-destructive/40 p-3 text-sm"
            >
              <p className="flex items-center gap-2 font-medium">
                <AlertTriangleIcon className="size-4 text-destructive" aria-hidden />
                Some text may be hard to read
              </p>
              <ul className="mt-1 list-disc pl-6 text-muted-foreground">
                {warnings.map((w) => (
                  <li key={w.pair}>
                    {w.pair}: contrast {w.ratio}:1
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-muted-foreground">
                Aim for at least 4.5:1 for text. You can still save.
              </p>
            </div>
          )}
        </Panel>

        <Panel title="Typography and shape">
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            {(["heading", "body"] as const).map((k) => (
              <Field key={k} label={k === "heading" ? "Heading font" : "Body font"}>
                {(id, describedBy) => (
                  <select
                    id={id}
                    aria-describedby={describedBy}
                    className={SELECT}
                    value={form.fonts[k]}
                    onChange={(e) => setIn("fonts", { [k]: e.target.value as FontKey })}
                  >
                    {(["sans", "serif"] as const).map((cat) => (
                      <optgroup key={cat} label={cat === "sans" ? "Sans serif" : "Serif"}>
                        {FONT_KEYS.filter((f) => FONT_LABELS[f].category === cat).map((f) => (
                          <option key={f} value={f}>
                            {FONT_LABELS[f].label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                )}
              </Field>
            ))}
            <Field
              label={`Corner roundness (${form.radius.toFixed(2)} rem)`}
              className="sm:col-span-2"
            >
              {(id, describedBy) => (
                <input
                  id={id}
                  aria-describedby={describedBy}
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.125}
                  value={form.radius}
                  className="accent-primary"
                  aria-valuetext={form.radius === 0 ? "Square" : `${form.radius} rem`}
                  onChange={(e) => set("radius", Number(e.target.value))}
                />
              )}
            </Field>
          </div>
        </Panel>

        <Panel title="Announcement bar" description="A one-line message above the header.">
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Checkbox
                checked={form.announcement.enabled}
                onChange={(v) => setIn("announcement", { enabled: v })}
              >
                Show the announcement bar
              </Checkbox>
            </div>
            {text(
              "Message",
              "announcement.text",
              form.announcement.text,
              (v) => setIn("announcement", { text: v }),
              { maxLength: 200 },
            )}
            {text(
              "Link (optional)",
              "announcement.href",
              form.announcement.href,
              (v) => setIn("announcement", { href: v }),
              { placeholder: "/collections/sale" },
            )}
          </div>
        </Panel>

        <Panel title="Contact">
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            {text(
              "Email",
              "contact.email",
              form.contact.email,
              (v) => setIn("contact", { email: v }),
              {
                inputMode: "email",
              },
            )}
            {text("Phone (optional)", "contact.phone", form.contact.phone, (v) =>
              setIn("contact", { phone: v }),
            )}
            <Field
              label="Address (optional)"
              error={errors["contact.address"]}
              className="sm:col-span-2"
            >
              {(id, describedBy) => (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  rows={2}
                  value={form.contact.address ?? ""}
                  onChange={(e) => setIn("contact", { address: e.target.value })}
                />
              )}
            </Field>
          </div>
        </Panel>

        <Panel
          title="Social links"
          description="Full addresses, e.g. https://instagram.com/yourstore."
        >
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            {SOCIAL_FIELDS.map((s) => (
              <Fragment key={s.key}>
                {text(
                  s.label,
                  `social.${s.key}`,
                  form.social[s.key],
                  (v) => setIn("social", { [s.key]: v }),
                  { inputMode: "url", placeholder: "https://" },
                )}
              </Fragment>
            ))}
          </div>
        </Panel>

        <Panel title="Search engines and sharing">
          <div className="grid gap-4 p-4">
            {text("Home page title", "seo.defaultTitle", form.seo.defaultTitle, (v) =>
              setIn("seo", { defaultTitle: v }),
            )}
            {text(
              "Title pattern for other pages (%s is the page title)",
              "seo.titleTemplate",
              form.seo.titleTemplate,
              (v) => setIn("seo", { titleTemplate: v }),
            )}
            <Field label="Description" error={errors["seo.description"]}>
              {(id, describedBy) => (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  rows={3}
                  maxLength={300}
                  value={form.seo.description}
                  onChange={(e) => setIn("seo", { description: e.target.value })}
                  aria-invalid={!!errors["seo.description"]}
                />
              )}
            </Field>
          </div>
        </Panel>

        <Panel title="Features">
          <div className="grid gap-3 p-4">
            {FEATURE_FIELDS.map((f) => (
              <Checkbox
                key={f.key}
                checked={form.features[f.key]}
                onChange={(v) => setIn("features", { [f.key]: v })}
              >
                {f.label}
              </Checkbox>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:sticky lg:top-4">
        <Preview form={form} fallback={defaults} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending || !validColors}>
            {pending ? "Saving…" : "Save brand"}
          </Button>
          {customized && (
            <ConfirmDialog
              trigger={
                <Button type="button" variant="outline" disabled={pending}>
                  <RotateCcwIcon /> Reset to defaults
                </Button>
              }
              title="Reset the brand to the defaults?"
              description="Name, logo, colors, fonts and the rest go back to the template's brand.config.ts. Uploaded images are not deleted."
              confirmLabel="Reset brand"
              onConfirm={async () => {
                const r = await resetBrandSettingsAction();
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success("Brand reset to the defaults.");
              }}
            />
          )}
        </div>
        {!validColors && (
          <p className="text-sm text-destructive">
            Use 6-digit hex colors: # followed by six digits or letters a–f.
          </p>
        )}
      </div>
    </form>
  );
}

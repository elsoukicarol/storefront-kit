"use client";

import { RotateCcwIcon, SendIcon } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field } from "@/components/admin/form-fields";
import { Checkbox } from "@/components/admin/orders/order-actions";
import { Panel } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EMAIL_TEMPLATES, type EditableEmailKey, type EmailCopy } from "@/lib/email/templates";
import {
  previewEmailAction,
  resetEmailTemplateAction,
  saveEmailTemplateAction,
  sendTestEmailAction,
} from "@/server/actions/admin/content";

type FieldName = keyof EmailCopy;

export function EmailTemplateEditor({
  templateKey,
  initial,
  customized,
}: {
  templateKey: EditableEmailKey;
  initial: EmailCopy & { isEnabled: boolean };
  customized: boolean;
}) {
  const def = EMAIL_TEMPLATES[templateKey];
  const [t, setT] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [sending, startSending] = useTransition();
  const lastField = useRef<FieldName>("body");
  const inputs = useRef<Partial<Record<FieldName, HTMLInputElement | HTMLTextAreaElement | null>>>(
    {},
  );
  const set = <K extends keyof typeof t>(key: K, value: (typeof t)[K]) =>
    setT((prev) => ({ ...prev, [key]: value }));

  // Re-render the preview shortly after typing stops.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const r = await previewEmailAction(templateKey, t);
      if (cancelled) return;
      if (r.ok) {
        setPreview(r.data);
        setErrors({});
      } else {
        setErrors(r.fieldErrors ?? {});
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [templateKey, t]);

  function insert(name: string) {
    const field = lastField.current;
    const el = inputs.current[field];
    const token = `{{${name}}}`;
    const value = t[field];
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    set(field, value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  function save() {
    startTransition(async () => {
      const r = await saveEmailTemplateAction(templateKey, t);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      toast.success("Email saved.");
    });
  }

  const bind = (name: FieldName) => ({
    ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
      inputs.current[name] = el;
    },
    onFocus: () => {
      lastField.current = name;
    },
    value: t[name],
    "aria-invalid": !!errors[name],
  });

  return (
    <form
      className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-6">
        <Panel title="Message" description={def.description}>
          <div className="grid gap-4 p-4">
            {def.canDisable && (
              <Checkbox checked={t.isEnabled} onChange={(v) => set("isEnabled", v)}>
                Send this email
              </Checkbox>
            )}
            <Field label="Subject" error={errors.subject}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  maxLength={150}
                  {...bind("subject")}
                  ref={bind("subject").ref as React.Ref<HTMLInputElement>}
                  onChange={(e) => set("subject", e.target.value)}
                />
              )}
            </Field>
            <Field
              label="Preview text (shown after the subject in most inboxes)"
              error={errors.preheader}
            >
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  maxLength={150}
                  {...bind("preheader")}
                  ref={bind("preheader").ref as React.Ref<HTMLInputElement>}
                  onChange={(e) => set("preheader", e.target.value)}
                />
              )}
            </Field>
            <Field label="Heading" error={errors.heading}>
              {(id, describedBy) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  maxLength={120}
                  {...bind("heading")}
                  ref={bind("heading").ref as React.Ref<HTMLInputElement>}
                  onChange={(e) => set("heading", e.target.value)}
                />
              )}
            </Field>
            <Field label="Message" error={errors.body}>
              {(id, describedBy) => (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  rows={6}
                  maxLength={5000}
                  {...bind("body")}
                  ref={bind("body").ref as React.Ref<HTMLTextAreaElement>}
                  onChange={(e) => set("body", e.target.value)}
                />
              )}
            </Field>
            <p className="text-sm text-muted-foreground">
              Use **bold**, *italic*, [links](https://example.com) and blank lines between
              paragraphs.
            </p>
          </div>
        </Panel>

        <Panel title="Placeholders" description="Insert into the field you last clicked.">
          <ul className="divide-y text-sm">
            {def.placeholders.map((p) => (
              <li key={p.name} className="flex items-center gap-3 px-4 py-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="font-mono"
                  onClick={() => insert(p.name)}
                  aria-label={`Insert ${p.description.toLowerCase()} placeholder`}
                >
                  {`{{${p.name}}}`}
                </Button>
                <span className="text-muted-foreground">{p.description}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save email"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={sending}
            onClick={() =>
              startSending(async () => {
                const r = await sendTestEmailAction(templateKey, t);
                if (r.ok) toast.success(`Test sent to ${r.data.to}.`);
                else toast.error(r.error);
              })
            }
          >
            <SendIcon /> {sending ? "Sending…" : "Send me a test"}
          </Button>
          {customized && (
            <ConfirmDialog
              trigger={
                <Button type="button" variant="ghost" disabled={pending}>
                  <RotateCcwIcon /> Reset to default
                </Button>
              }
              title="Reset this email to the default wording?"
              description="Your changes to the subject, heading and message are replaced with the template's original copy."
              confirmLabel="Reset email"
              onConfirm={async () => {
                const r = await resetEmailTemplateAction(templateKey);
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success("Email reset to the default.");
              }}
            />
          )}
        </div>
      </div>

      <Panel
        title="Preview"
        description={preview ? `Subject: ${preview.subject}` : "Rendering…"}
        className="xl:sticky xl:top-4"
      >
        {preview && (
          <iframe
            title="Email preview"
            srcDoc={preview.html}
            sandbox=""
            className="h-[42rem] w-full rounded-b-lg bg-muted"
          />
        )}
      </Panel>
    </form>
  );
}

"use client";

import { ImageIcon, Loader2Icon, XIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { uploadImages } from "@/components/admin/products/editor/media-manager";
import { Button } from "@/components/ui/button";

/** One uploaded image (banner, logo): pick a file, see it, remove it. */
export function ImageField({
  label,
  help,
  value,
  onChange,
  error,
  previewClassName = "aspect-[16/7] w-full object-cover",
}: {
  label: string;
  help?: string;
  value: string | null;
  onChange: (url: string | null) => void;
  error?: string;
  previewClassName?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      const [item] = await uploadImages([files[0]!]);
      if (item) onChange(item.url);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-1.5">
      <span id={`${id}-label`} className="text-sm font-medium">
        {label}
      </span>
      {value ? (
        <div className="relative overflow-hidden rounded-md border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of an arbitrary upload */}
          <img src={value} alt="" className={previewClassName} />
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="absolute top-2 right-2"
            aria-label={`Remove ${label.toLowerCase()}`}
            onClick={() => onChange(null)}
          >
            <XIcon />
          </Button>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          aria-describedby={help ? `${id}-help` : undefined}
          onClick={() => input.current?.click()}
        >
          {busy ? <Loader2Icon className="animate-spin" /> : <ImageIcon />}
          {busy
            ? "Uploading…"
            : value
              ? `Replace ${label.toLowerCase()}`
              : `Upload ${label.toLowerCase()}`}
        </Button>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
          className="sr-only"
          tabIndex={-1}
          aria-labelledby={`${id}-label`}
          onChange={(e) => void pick(e.target.files)}
        />
      </div>
      {help && (
        <p id={`${id}-help`} className="text-sm text-muted-foreground">
          {help}
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

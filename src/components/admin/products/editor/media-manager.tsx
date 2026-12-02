"use client";

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ImagePlusIcon,
  Loader2Icon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resizeForUpload } from "@/lib/media/resize-client";
import { ALLOWED_IMAGE_TYPES, MAX_FILES_PER_UPLOAD } from "@/lib/media/validate";

export type MediaItem = { mediaId: string; url: string; alt: string | null };

type UploadResponse = {
  results?: (
    | { ok: true; media: { id: string; url: string; alt: string | null } }
    | { ok: false; error: string }
  )[];
  error?: string;
};

export async function uploadImages(files: File[]): Promise<MediaItem[]> {
  const body = new FormData();
  const prepared = await Promise.allSettled(files.map(resizeForUpload));
  for (const [i, result] of prepared.entries()) {
    if (result.status === "fulfilled") body.append("files", result.value);
    else toast.error((result.reason as Error).message ?? `${files[i]!.name} couldn't be prepared.`);
  }
  if (!body.has("files")) return [];
  const response = await fetch("/api/admin/uploads", { method: "POST", body });
  const json = (await response.json().catch(() => ({}))) as UploadResponse;
  if (!response.ok) {
    toast.error(json.error ?? "Upload failed.");
    return [];
  }
  const items: MediaItem[] = [];
  for (const r of json.results ?? []) {
    if (r.ok) items.push({ mediaId: r.media.id, url: r.media.url, alt: r.media.alt });
    else toast.error(r.error);
  }
  return items;
}

/**
 * Product images: drop or pick files, reorder by dragging (or with the arrow
 * buttons, for keyboards), the first image is the main one, alt text per image.
 */
export function MediaManager({
  images,
  onChange,
  onAppend,
  productTitle,
}: {
  images: MediaItem[];
  onChange: (images: MediaItem[]) => void;
  /** Called when uploads finish; appends to the latest list (uploads outlive renders). */
  onAppend: (images: MediaItem[]) => void;
  productTitle: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const addFiles = async (list: FileList | File[]) => {
    const files = [...list].filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) {
      toast.error("Choose image files (JPEG, PNG, WebP, AVIF or GIF).");
      return;
    }
    if (files.length > MAX_FILES_PER_UPLOAD) {
      toast.error(`Add at most ${MAX_FILES_PER_UPLOAD} images at a time.`);
      return;
    }
    setUploading((n) => n + files.length);
    try {
      const added = await uploadImages(files);
      if (added.length) onAppend(added);
    } finally {
      setUploading((n) => n - files.length);
    }
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    onChange(next);
  };

  return (
    <div className="grid gap-3">
      {images.length > 0 && (
        <ul
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
          aria-label="Product images"
        >
          {images.map((image, i) => (
            <li
              key={image.mediaId}
              draggable
              onDragStart={() => setDragIndex(i)}
              onDragEnd={() => setDragIndex(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (dragIndex !== null) move(dragIndex, i);
                setDragIndex(null);
              }}
              className={cn(
                "group grid gap-1.5 rounded-md border bg-background p-1.5",
                dragIndex === i && "opacity-50",
              )}
              data-testid="product-image"
            >
              <div className="relative aspect-square cursor-grab overflow-hidden rounded bg-muted active:cursor-grabbing">
                <Image
                  src={image.url}
                  alt={image.alt ?? ""}
                  fill
                  sizes="200px"
                  className="object-cover"
                  unoptimized={image.url.endsWith(".svg")}
                />
                {i === 0 && (
                  <span className="absolute top-1 left-1 rounded bg-background/90 px-1.5 py-0.5 text-xs font-medium">
                    Main
                  </span>
                )}
              </div>
              <Input
                aria-label={`Alt text for image ${i + 1}`}
                placeholder="Alt text"
                value={image.alt ?? ""}
                maxLength={200}
                onChange={(e) =>
                  onChange(
                    images.map((img, j) =>
                      j === i ? { ...img, alt: e.target.value || null } : img,
                    ),
                  )
                }
                className="h-8 text-xs"
              />
              <div className="flex justify-between">
                <div className="flex">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move image ${i + 1} earlier`}
                    disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowLeftIcon />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move image ${i + 1} later`}
                    disabled={i === images.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowRightIcon />
                  </Button>
                  {i > 0 && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Make image ${i + 1} the main image`}
                      title="Make main image"
                      onClick={() => move(i, 0)}
                    >
                      <StarIcon />
                    </Button>
                  )}
                </div>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remove image ${i + 1}`}
                  onClick={() => onChange(images.filter((_, j) => j !== i))}
                >
                  <Trash2Icon />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragOver(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm text-muted-foreground transition-colors",
          dragOver && "border-primary bg-primary/5",
        )}
      >
        {uploading > 0 ? (
          <p className="flex items-center gap-2" role="status">
            <Loader2Icon className="size-4 animate-spin" aria-hidden /> Uploading {uploading} image
            {uploading === 1 ? "" : "s"}…
          </p>
        ) : (
          <>
            <ImagePlusIcon className="size-6" aria-hidden />
            <p>Drop images here, or</p>
          </>
        )}
        <input
          ref={input}
          type="file"
          multiple
          accept={ALLOWED_IMAGE_TYPES.join(",")}
          className="sr-only"
          aria-label={`Add images of ${productTitle || "the product"}`}
          data-testid="image-input"
          onChange={(e) => {
            if (e.target.files?.length) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => input.current?.click()}
          disabled={uploading > 0}
        >
          Choose images
        </Button>
        <p className="text-xs">
          JPEG, PNG, WebP, AVIF or GIF. Large photos are resized automatically.
        </p>
      </div>
    </div>
  );
}

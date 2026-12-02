import "server-only";

import { randomBytes } from "node:crypto";

import { checkImageUpload, mediaKey } from "@/lib/media/validate";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { storage } from "@/server/providers/storage";

import { processImage } from "./process";

export type UploadedMedia = {
  id: string;
  url: string;
  width: number;
  height: number;
  alt: string | null;
};
export type UploadResult =
  { ok: true; media: UploadedMedia } | { ok: false; name: string; error: string };

/** Validate, normalize, store and record one uploaded image. */
export async function storeUploadedImage(file: File, user: CurrentUser): Promise<UploadResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkImageUpload({ name: file.name, size: file.size, bytes });
  if (!check.ok) return { ok: false, name: file.name, error: check.error };

  let processed;
  try {
    processed = await processImage(bytes);
  } catch {
    return { ok: false, name: file.name, error: `${file.name} couldn't be read as an image.` };
  }
  const key = mediaKey(file.name, randomBytes(8).toString("hex"), processed.ext);
  const { url } = await storage().put(key, processed.bytes, processed.mimeType);
  const media = await db.mediaAsset.create({
    data: {
      storageKey: key,
      url,
      mimeType: processed.mimeType,
      sizeBytes: processed.bytes.byteLength,
      width: processed.width,
      height: processed.height,
      uploadedById: user.id,
    },
    select: { id: true, url: true, width: true, height: true, alt: true },
  });
  return {
    ok: true,
    media: {
      ...media,
      width: media.width ?? processed.width,
      height: media.height ?? processed.height,
    },
  };
}

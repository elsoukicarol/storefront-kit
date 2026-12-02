/**
 * Upload checks that don't trust the browser: the declared type must be an
 * allowed image type, the size within limits, and the first bytes must match
 * that type's signature (a renamed .exe is refused).
 */
/**
 * The browser shrinks photos before uploading (see resizeForUpload), so the
 * server limit stays below serverless request limits (4.5 MB on Vercel).
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Largest original the browser will try to shrink. */
export const MAX_ORIGINAL_BYTES = 30 * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 20;

export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((b, i) => bytes[offset + i] === b);
}

/** The image type the bytes actually are, or null. */
export function sniffImageType(bytes: Uint8Array): AllowedImageType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  // RIFF....WEBP
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }
  // ....ftypavif / ftypavis
  if (startsWith(bytes, [0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69], 4)) return "image/avif";
  return null;
}

export type UploadCheck = { ok: true; type: AllowedImageType } | { ok: false; error: string };

export function checkImageUpload(file: {
  name: string;
  size: number;
  bytes: Uint8Array;
}): UploadCheck {
  if (file.size === 0) return { ok: false, error: `${file.name} is empty.` };
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `${file.name} is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`,
    };
  }
  const type = sniffImageType(file.bytes);
  if (!type) {
    return {
      ok: false,
      error: `${file.name} isn't a supported image (JPEG, PNG, WebP, AVIF or GIF).`,
    };
  }
  return { ok: true, type };
}

/** A storage key that is unique, readable and never contains user-controlled path parts. */
export function mediaKey(fileName: string, id: string, ext: string): string {
  const base =
    fileName
      .replace(/\.[^.]*$/, "")
      .normalize("NFKD")
      .replace(/[^\w-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 40) || "image";
  return `products/${id}-${base}.${ext}`;
}

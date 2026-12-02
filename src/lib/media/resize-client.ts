/**
 * Shrink a photo in the browser before uploading, so 12-megapixel phone
 * pictures fit the server's upload limit and upload quickly. The server
 * re-encodes anyway; this only has to make the file small. Browser-only.
 */
import { MAX_ORIGINAL_BYTES, MAX_UPLOAD_BYTES } from "./validate";

const MAX_SIDE = 2400;

export async function resizeForUpload(file: File): Promise<File> {
  if (file.size > MAX_ORIGINAL_BYTES) {
    throw new Error(`${file.name} is larger than ${MAX_ORIGINAL_BYTES / 1024 / 1024} MB.`);
  }
  // Small files are sent as they are (keeps GIF animation and exact quality).
  if (file.size <= MAX_UPLOAD_BYTES && file.type === "image/gif") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Not decodable here (e.g. AVIF in an older browser): let the server decide.
    return file;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= MAX_UPLOAD_BYTES) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.9, 0.8, 0.65]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality),
    );
    if (blob && blob.size <= MAX_UPLOAD_BYTES) {
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
    }
  }
  throw new Error(`${file.name} is too large even after resizing.`);
}

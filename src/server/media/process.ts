import "server-only";

import sharp from "sharp";

/**
 * Normalize an uploaded image: apply EXIF rotation, strip metadata (GPS!),
 * fit within MAX_DIMENSION and re-encode as WebP. Decoding with sharp also
 * proves the file really is an image.
 */
export const MAX_DIMENSION = 2000;

export type ProcessedImage = {
  bytes: Uint8Array;
  width: number;
  height: number;
  mimeType: "image/webp";
  ext: "webp";
};

export async function processImage(input: Uint8Array): Promise<ProcessedImage> {
  const { data, info } = await sharp(input, { limitInputPixels: 100_000_000 })
    .rotate()
    .resize({
      width: MAX_DIMENSION,
      height: MAX_DIMENSION,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return {
    bytes: new Uint8Array(data),
    width: info.width,
    height: info.height,
    mimeType: "image/webp",
    ext: "webp",
  };
}

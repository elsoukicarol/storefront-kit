import Image from "next/image";

import { cn } from "cn";

import type { ImageData } from "@/server/catalog/types";

type ProductImageProps = {
  image: ImageData | null;
  sizes: string;
  /** Likely the largest thing on screen: load now, ahead of other images. */
  priority?: boolean;
  className?: string;
};

/** Square product image that fills its container; a neutral tile when there is no image. */
export function ProductImage({ image, sizes, priority, className }: ProductImageProps) {
  if (!image) {
    return <div className={cn("size-full bg-muted", className)} aria-hidden />;
  }
  return (
    <Image
      src={image.url}
      alt={image.alt}
      fill
      sizes={sizes}
      loading={priority ? "eager" : undefined}
      fetchPriority={priority ? "high" : undefined}
      // Vector images don't benefit from the image optimizer.
      unoptimized={image.url.endsWith(".svg")}
      className={cn("object-cover", className)}
    />
  );
}

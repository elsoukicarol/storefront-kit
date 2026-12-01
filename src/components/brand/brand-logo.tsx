import Image from "next/image";

import type { BrandConfig } from "@/lib/brand/schema";

type BrandLogoProps = {
  brand: Pick<BrandConfig, "name" | "logo">;
  variant?: "default" | "inverse" | "mark";
  className?: string;
  priority?: boolean;
};

/** The store logo, falling back to the default logo when a variant isn't set. */
export function BrandLogo({ brand, variant = "default", className, priority }: BrandLogoProps) {
  const src = brand.logo[variant] ?? brand.logo.default;
  const isMark = variant === "mark" && brand.logo.mark;
  return (
    <Image
      src={src}
      alt={brand.logo.alt ?? brand.name}
      width={isMark ? 40 : 220}
      height={40}
      priority={priority}
      // SVG logos are served as-is; raster logos go through image optimization.
      unoptimized={src.endsWith(".svg")}
      className={className}
    />
  );
}

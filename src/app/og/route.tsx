import { ImageResponse } from "next/og";

import { readableOn } from "@/lib/brand/color";
import { getBrand } from "@/server/settings/brand";

/**
 * The default social sharing image (1200×630): the store's name and tagline
 * in its own colors. Used when a page has no image of its own and the owner
 * hasn't uploaded one (Settings → Brand → SEO).
 */
export async function GET() {
  const brand = await getBrand();
  const { primary, background, foreground } = brand.colors;
  const onPrimary = readableOn(primary, background, foreground);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 96,
        background: primary,
        color: onPrimary,
      }}
    >
      <div style={{ fontSize: 88, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>
        {brand.name}
      </div>
      {brand.tagline && (
        <div style={{ marginTop: 28, fontSize: 40, lineHeight: 1.3, opacity: 0.85 }}>
          {brand.tagline}
        </div>
      )}
      <div
        style={{
          position: "absolute",
          left: 96,
          right: 96,
          bottom: 72,
          height: 6,
          background: brand.colors.accent,
          borderRadius: 3,
        }}
      />
    </div>,
    { width: 1200, height: 630 },
  );
}

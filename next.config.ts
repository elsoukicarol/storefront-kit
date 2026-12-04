import type { NextConfig } from "next";

import { resolveStorageEnv } from "./src/lib/storage-env";

/** Uploaded images served from an S3-compatible bucket / CDN must be allowed for next/image. */
function remoteImagePatterns(): NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> {
  const publicUrl = resolveStorageEnv(process.env).S3_PUBLIC_URL;
  if (!publicUrl) return [];
  try {
    const url = new URL(publicUrl);
    return [
      {
        protocol: url.protocol.replace(":", "") as "http" | "https",
        hostname: url.hostname,
        port: url.port,
        pathname: `${url.pathname.replace(/\/+$/, "")}/**`,
      },
    ];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // forbidden() / unauthorized() for admin permission checks.
  experimental: { authInterrupts: true },
  images: { remotePatterns: remoteImagePatterns() },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

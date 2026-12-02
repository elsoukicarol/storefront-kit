import "server-only";

import { env } from "@/server/env";

import { createLocalStorage } from "./local";
import { createS3Storage } from "./s3";
import type { StorageProvider } from "./types";

let cached: StorageProvider | undefined;
let local: ReturnType<typeof createLocalStorage> | undefined;

export function localStorage() {
  local ??= createLocalStorage(env().STORAGE_LOCAL_DIR);
  return local;
}

export function storage(): StorageProvider {
  if (cached) return cached;
  const e = env();
  cached =
    e.STORAGE_PROVIDER === "s3"
      ? createS3Storage({
          bucket: e.S3_BUCKET!,
          region: e.S3_REGION,
          endpoint: e.S3_ENDPOINT,
          accessKeyId: e.S3_ACCESS_KEY_ID!,
          secretAccessKey: e.S3_SECRET_ACCESS_KEY!,
          publicUrl: e.S3_PUBLIC_URL!,
        })
      : localStorage();
  return cached;
}

export type { StorageProvider } from "./types";

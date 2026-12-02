import "server-only";

import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

import type { StorageProvider } from "./types";

/** Any S3-compatible bucket. Objects are public-read through `publicUrl`. */
export function createS3Storage(config: {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string;
}): StorageProvider {
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    // Path-style URLs work with MinIO and most non-AWS providers.
    forcePathStyle: Boolean(config.endpoint),
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  const base = config.publicUrl.replace(/\/+$/, "");
  return {
    id: "s3",
    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          // Keys are unique per upload, so objects never change.
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
      return { url: `${base}/${key}` };
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
    },
  };
}

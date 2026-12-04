import { describe, expect, it } from "vitest";

import { resolveStorageEnv } from "./storage-env";

const neon = {
  AWS_ENDPOINT_URL_S3: "https://storage.example.neon.tech/",
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "neon-key",
  AWS_SECRET_ACCESS_KEY: "neon-secret",
};

describe("resolveStorageEnv", () => {
  it("fills S3_* from Neon's AWS_* variables and derives the public URL", () => {
    const out = resolveStorageEnv({ ...neon, S3_BUCKET: "media" });
    expect(out).toMatchObject({
      S3_ENDPOINT: "https://storage.example.neon.tech/",
      S3_REGION: "us-east-1",
      S3_ACCESS_KEY_ID: "neon-key",
      S3_SECRET_ACCESS_KEY: "neon-secret",
      S3_PUBLIC_URL: "https://storage.example.neon.tech/media",
    });
  });

  it("lets explicit S3_* values win, treating empty strings as unset", () => {
    const out = resolveStorageEnv({
      ...neon,
      S3_BUCKET: "media",
      S3_REGION: "",
      S3_ENDPOINT: "https://r2.example.com",
      S3_ACCESS_KEY_ID: "r2-key",
      S3_PUBLIC_URL: "https://cdn.example.com",
    });
    expect(out).toMatchObject({
      S3_ENDPOINT: "https://r2.example.com",
      S3_REGION: "us-east-1",
      S3_ACCESS_KEY_ID: "r2-key",
      S3_SECRET_ACCESS_KEY: "neon-secret",
      S3_PUBLIC_URL: "https://cdn.example.com",
    });
  });

  it("leaves plain AWS S3 setups untouched (no endpoint, explicit public URL)", () => {
    const source = { S3_BUCKET: "b", S3_REGION: "eu-west-1", S3_PUBLIC_URL: "https://b.s3.aws" };
    expect(resolveStorageEnv(source)).toEqual(source);
  });

  it("derives no public URL without a bucket", () => {
    expect(resolveStorageEnv(neon).S3_PUBLIC_URL).toBeUndefined();
  });
});

/**
 * Fills the app's S3_* settings from the AWS-standard variables that Neon Object
 * Storage writes (`neon env pull` / `neon deploy`): AWS_ACCESS_KEY_ID,
 * AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL_S3 and AWS_REGION. An S3_* value that is set
 * always wins, so AWS S3, R2 or MinIO keep working exactly as before.
 *
 * With only S3_BUCKET set, the public URL becomes `<endpoint>/<bucket>`: Neon serves
 * public_read objects path-style from the branch endpoint.
 *
 * Plain function (no server-only import) so next.config.ts can use it for
 * next/image's allowed remote hosts.
 */
type Source = Record<string, string | undefined>;

const S3_KEYS = [
  "S3_ENDPOINT",
  "S3_REGION",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_PUBLIC_URL",
] as const;

export function resolveStorageEnv(source: Source): Source {
  const get = (key: string) => (source[key] === "" ? undefined : source[key]);
  const endpoint = get("S3_ENDPOINT") ?? get("AWS_ENDPOINT_URL_S3");
  const bucket = get("S3_BUCKET");
  const resolved: Record<(typeof S3_KEYS)[number], string | undefined> = {
    S3_ENDPOINT: endpoint,
    S3_REGION: get("S3_REGION") ?? get("AWS_REGION"),
    S3_ACCESS_KEY_ID: get("S3_ACCESS_KEY_ID") ?? get("AWS_ACCESS_KEY_ID"),
    S3_SECRET_ACCESS_KEY: get("S3_SECRET_ACCESS_KEY") ?? get("AWS_SECRET_ACCESS_KEY"),
    S3_PUBLIC_URL:
      get("S3_PUBLIC_URL") ??
      (endpoint && bucket ? `${endpoint.replace(/\/+$/, "")}/${bucket}` : undefined),
  };
  const out: Source = { ...source };
  for (const key of S3_KEYS) if (resolved[key] !== undefined) out[key] = resolved[key];
  return out;
}

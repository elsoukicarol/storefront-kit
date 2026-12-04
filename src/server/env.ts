import "server-only";

import { z } from "zod";

import { resolveStorageEnv } from "@/lib/storage-env";

/**
 * Server environment, validated once on first use. Add variables here (and to
 * .env.example) as features need them; never read process.env elsewhere.
 */
/** Treat `KEY=` (empty, as copied from .env.example) the same as unset. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url(),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),

  // Auth.js reads AUTH_SECRET / AUTH_TRUST_HOST itself; they're validated here so a
  // missing secret fails loudly at startup instead of on the first sign-in.
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters (npx auth secret)."),
  AUTH_GOOGLE_ID: optional(z.string().min(1)),
  AUTH_GOOGLE_SECRET: optional(z.string().min(1)),

  // Email: "mailpit" (local inbox at :8025), "resend" (production) or "console" (CI/tests).
  EMAIL_PROVIDER: z.enum(["mailpit", "resend", "console"]).default("mailpit"),
  EMAIL_FROM: optional(z.string().min(3)),
  MAILPIT_URL: z.url().default("http://localhost:8025"),
  RESEND_API_KEY: optional(z.string().min(1)),

  // Payments: "stripe", or "test" (built-in fake checkout, no keys needed). Defaults to
  // stripe when a secret key is set, otherwise test.
  PAYMENT_PROVIDER: optional(z.enum(["stripe", "test"])),
  STRIPE_SECRET_KEY: optional(
    z.string().regex(/^(sk|rk)_(test|live)_/, "Expected sk_test_… or sk_live_…"),
  ),
  STRIPE_WEBHOOK_SECRET: optional(z.string().startsWith("whsec_", "Expected whsec_…")),
  // The test provider marks orders paid without taking money, so production refuses it
  // unless this is a demo deployment that explicitly opts in.
  ALLOW_TEST_PAYMENTS: optional(z.enum(["true", "false"])),
  // Shared secret for /api/cron/* (Vercel Cron sends it as a Bearer token).
  CRON_SECRET: optional(z.string().min(16)),

  // File storage for uploaded images: "local" (disk, served from /media) or "s3"
  // (any S3-compatible bucket: AWS S3, Cloudflare R2, MinIO, Supabase Storage…).
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().min(1).default(".data/uploads"),
  S3_BUCKET: optional(z.string().min(1)),
  S3_REGION: z.string().min(1).default("auto"),
  S3_ENDPOINT: optional(z.url()),
  S3_ACCESS_KEY_ID: optional(z.string().min(1)),
  S3_SECRET_ACCESS_KEY: optional(z.string().min(1)),
  // Public base URL objects are served from (bucket URL, CDN or custom domain).
  S3_PUBLIC_URL: optional(z.url()),
  // Set by Vercel on its servers.
  VERCEL: optional(z.string()),

  // Public demo: shows a banner, turns off sign-up and blocks the few actions that would
  // lock other visitors out (see src/lib/demo.ts). Never on a real store.
  DEMO_MODE: optional(z.enum(["true", "false"])),
});

export type Env = z.infer<typeof envSchema>;

const refinedSchema = envSchema.superRefine((e, ctx) => {
  if (e.EMAIL_PROVIDER === "resend" && !e.RESEND_API_KEY) {
    ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "Required for Resend." });
  }
  const provider = e.PAYMENT_PROVIDER ?? (e.STRIPE_SECRET_KEY ? "stripe" : "test");
  if (provider === "stripe" && !e.STRIPE_SECRET_KEY) {
    ctx.addIssue({
      code: "custom",
      path: ["STRIPE_SECRET_KEY"],
      message: "Required when PAYMENT_PROVIDER=stripe.",
    });
  }
  if (provider === "stripe" && e.NODE_ENV === "production" && !e.STRIPE_WEBHOOK_SECRET) {
    ctx.addIssue({
      code: "custom",
      path: ["STRIPE_WEBHOOK_SECRET"],
      message: "Required in production: orders are only marked paid by the webhook.",
    });
  }
  if (provider === "test" && e.NODE_ENV === "production" && e.ALLOW_TEST_PAYMENTS !== "true") {
    ctx.addIssue({
      code: "custom",
      path: ["PAYMENT_PROVIDER"],
      message:
        "The test payment provider lets anyone mark orders paid. Set STRIPE_SECRET_KEY, or ALLOW_TEST_PAYMENTS=true for a demo store.",
    });
  }
  if (e.STORAGE_PROVIDER === "s3") {
    for (const key of [
      "S3_BUCKET",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
      "S3_PUBLIC_URL",
    ] as const) {
      if (!e[key])
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "Required when STORAGE_PROVIDER=s3.",
        });
    }
  }
  if (e.STORAGE_PROVIDER === "local" && e.NODE_ENV === "production" && e.VERCEL) {
    ctx.addIssue({
      code: "custom",
      path: ["STORAGE_PROVIDER"],
      message: "Vercel's disk is temporary, so uploads would vanish. Use STORAGE_PROVIDER=s3.",
    });
  }
  if (!!e.AUTH_GOOGLE_ID !== !!e.AUTH_GOOGLE_SECRET) {
    ctx.addIssue({
      code: "custom",
      path: ["AUTH_GOOGLE_SECRET"],
      message: "Set both AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET, or neither.",
    });
  }
});

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = refinedSchema.safeParse(resolveStorageEnv(process.env));
    if (!parsed.success) {
      throw new Error(
        `Invalid environment variables:\n${z.prettifyError(parsed.error)}\nSee .env.example.`,
      );
    }
    cached = parsed.data;
  }
  return cached;
}

export type PaymentProviderId = "stripe" | "test";

export function paymentProviderId(): PaymentProviderId {
  const e = env();
  return e.PAYMENT_PROVIDER ?? (e.STRIPE_SECRET_KEY ? "stripe" : "test");
}

/** Public demo mode (see src/lib/demo.ts). */
export function isDemoMode(): boolean {
  return env().DEMO_MODE === "true";
}

/** Google sign-in is offered only when both credentials are configured. */
export function googleAuthEnabled(): boolean {
  const e = env();
  return !!(e.AUTH_GOOGLE_ID && e.AUTH_GOOGLE_SECRET);
}

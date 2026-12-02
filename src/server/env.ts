import "server-only";

import { z } from "zod";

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
});

export type Env = z.infer<typeof envSchema>;

const refinedSchema = envSchema.superRefine((e, ctx) => {
  if (e.EMAIL_PROVIDER === "resend" && !e.RESEND_API_KEY) {
    ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "Required for Resend." });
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
    const parsed = refinedSchema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(
        `Invalid environment variables:\n${z.prettifyError(parsed.error)}\nSee .env.example.`,
      );
    }
    cached = parsed.data;
  }
  return cached;
}

/** Google sign-in is offered only when both credentials are configured. */
export function googleAuthEnabled(): boolean {
  const e = env();
  return !!(e.AUTH_GOOGLE_ID && e.AUTH_GOOGLE_SECRET);
}

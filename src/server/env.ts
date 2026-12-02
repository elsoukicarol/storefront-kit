import "server-only";

import { z } from "zod";

/**
 * Server environment, validated once on first use. Add variables here (and to
 * .env.example) as features need them; never read process.env elsewhere.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url(),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(
        `Invalid environment variables:\n${z.prettifyError(parsed.error)}\nSee .env.example.`,
      );
    }
    cached = parsed.data;
  }
  return cached;
}

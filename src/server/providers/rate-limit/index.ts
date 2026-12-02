import "server-only";

import { createHash } from "node:crypto";

import { db } from "@/server/db";

/**
 * Fixed-window rate limiter. Backed by Postgres (`RateLimitBucket`) so it works
 * across server instances with no extra infrastructure; swap in Redis/Upstash by
 * implementing the same interface.
 */
export type RateLimiter = {
  /** Whether the key is still under its limit (does not count an attempt). */
  check(key: string, limit: number): Promise<{ allowed: boolean; retryAfterSeconds: number }>;
  /** Count one attempt. Returns the count in the current window. */
  hit(key: string, windowSeconds: number): Promise<number>;
  reset(key: string): Promise<void>;
};

/** Keys contain emails and IPs; store only a hash of them. */
export function rateLimitKey(bucket: string, identifier: string): string {
  const digest = createHash("sha256").update(identifier.toLowerCase()).digest("base64url");
  return `${bucket}:${digest.slice(0, 32)}`;
}

export const postgresRateLimiter: RateLimiter = {
  async check(key, limit) {
    const bucket = await db.rateLimitBucket.findUnique({ where: { key } });
    if (!bucket || bucket.resetAt <= new Date() || bucket.count < limit) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((bucket.resetAt.getTime() - Date.now()) / 1000),
    };
  },

  async hit(key, windowSeconds) {
    // One atomic upsert: start a new window if the old one expired, otherwise count up.
    const rows = await db.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${key}, 1, now() + make_interval(secs => ${windowSeconds}))
      ON CONFLICT ("key") DO UPDATE SET
        "count"   = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN 1
                         ELSE "RateLimitBucket"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN EXCLUDED."resetAt"
                         ELSE "RateLimitBucket"."resetAt" END
      RETURNING "count"`;
    // Occasionally sweep long-expired buckets so the table stays small.
    if (Math.random() < 0.01) {
      await db.rateLimitBucket.deleteMany({
        where: { resetAt: { lt: new Date(Date.now() - 86_400_000) } },
      });
    }
    return rows[0]?.count ?? 1;
  },

  async reset(key) {
    await db.rateLimitBucket.deleteMany({ where: { key } });
  },
};

export const rateLimiter: RateLimiter = postgresRateLimiter;

/**
 * The client's IP as reported by the proxy in front of the app. Only trustworthy
 * behind a proxy that overwrites X-Forwarded-For (Vercel, Fly, nginx, …).
 */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

/** Limits for auth endpoints: attempts per window. Failed sign-ins are what count. */
export const AUTH_LIMITS = {
  signInPerEmail: { limit: 10, windowSeconds: 15 * 60 },
  signInPerIp: { limit: 50, windowSeconds: 15 * 60 },
  signUpPerIp: { limit: 10, windowSeconds: 60 * 60 },
  resetPerEmail: { limit: 3, windowSeconds: 60 * 60 },
  resetPerIp: { limit: 20, windowSeconds: 60 * 60 },
} as const;

/**
 * Placing an order reserves stock, so unlimited attempts would let someone hold
 * the whole inventory with checkouts they never pay for.
 */
export const CHECKOUT_LIMITS = {
  placeOrderPerIp: { limit: 15, windowSeconds: 15 * 60 },
} as const;

/** Reviews go to a moderation queue; this keeps one account from flooding it. */
export const REVIEW_LIMITS = {
  submitPerUser: { limit: 10, windowSeconds: 60 * 60 },
} as const;

/** Check and count in one go, for endpoints where every attempt counts. */
export async function consume(
  key: string,
  { limit, windowSeconds }: { limit: number; windowSeconds: number },
): Promise<boolean> {
  const count = await rateLimiter.hit(key, windowSeconds);
  return count <= limit;
}

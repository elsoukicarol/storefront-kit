import "server-only";

import { timingSafeEqual } from "node:crypto";

import { env } from "@/server/env";

/**
 * Cron routes require CRON_SECRET, sent as `Authorization: Bearer <secret>`
 * (Vercel Cron does this for you). Returns an error response, or null when
 * the request may run.
 */
export function rejectUnauthorizedCron(request: Request): Response | null {
  const secret = env().CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set." }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  return null;
}

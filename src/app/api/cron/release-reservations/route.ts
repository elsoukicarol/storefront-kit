import { timingSafeEqual } from "node:crypto";

import { env } from "@/server/env";
import { releaseExpiredReservations } from "@/server/orders/lifecycle";

/**
 * Cancels unpaid online orders whose stock reservation ran out. Stripe's
 * `checkout.session.expired` webhook normally does this already; schedule this
 * route as a safety net (vercel.json runs it daily, the most often
 * Vercel's Hobby plan allows; every new checkout also runs it). Requires CRON_SECRET,
 * sent as `Authorization: Bearer <secret>` (Vercel Cron does this for you).
 */
export async function GET(request: Request) {
  const secret = env().CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set." }, { status: 503 });

  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const released = await releaseExpiredReservations(200);
  return Response.json({ released });
}

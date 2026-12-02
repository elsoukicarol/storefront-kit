import { rejectUnauthorizedCron } from "@/server/cron";
import { releaseExpiredReservations } from "@/server/orders/lifecycle";

/**
 * Cancels unpaid online orders whose stock reservation ran out. Stripe's
 * `checkout.session.expired` webhook normally does this already; schedule this
 * route as a safety net (vercel.json runs it daily, the most often
 * Vercel's Hobby plan allows; every new checkout also runs it).
 */
export async function GET(request: Request) {
  const rejected = rejectUnauthorizedCron(request);
  if (rejected) return rejected;
  const released = await releaseExpiredReservations(200);
  return Response.json({ released });
}

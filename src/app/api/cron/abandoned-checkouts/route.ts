import { rejectUnauthorizedCron } from "@/server/cron";
import { runAbandonedCheckoutJob } from "@/server/marketing/abandoned";

/**
 * Sends abandoned-checkout reminders that are due (when turned on in
 * Marketing → Abandoned checkouts) and deletes old guest snapshots.
 * vercel.json runs it daily (Vercel Hobby's limit); on a plan that allows
 * it, run it hourly so reminders go out close to the chosen delay.
 */
export async function GET(request: Request) {
  const rejected = rejectUnauthorizedCron(request);
  if (rejected) return rejected;
  return Response.json(await runAbandonedCheckoutJob(100));
}

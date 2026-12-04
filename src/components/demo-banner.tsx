import { isDemoMode } from "@/server/env";

/**
 * Shown on every storefront and admin page when DEMO_MODE=true. The reset interval
 * matches the schedule in .github/workflows/demo-reset.yml.
 */
export function DemoBanner() {
  if (!isDemoMode()) return null;
  return (
    <div className="bg-foreground px-4 py-2 text-center text-sm text-background">
      <strong className="font-semibold">Public demo:</strong> shared with other visitors and reset
      every 6 hours. Don&apos;t enter real personal details.
    </div>
  );
}

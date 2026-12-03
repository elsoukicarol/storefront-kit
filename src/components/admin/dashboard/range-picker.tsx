import { CalendarIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ANALYTICS_PRESET_LABEL,
  ANALYTICS_PRESETS,
  rangeQuery,
  type AnalyticsRange,
} from "@/lib/analytics/range";

const chip = "rounded-full border px-3 py-1 text-sm hover:bg-muted";
const chipActive = "border-primary bg-primary/10 text-primary-text";

/**
 * Preset ranges as links, and a custom range as a plain GET form (no
 * JavaScript needed). Dates are UTC days, like every number on the page.
 */
export function RangePicker({
  range,
  today,
  children,
}: {
  range: AnalyticsRange;
  /** "YYYY-MM-DD" (UTC), the latest day that can be picked. */
  today: string;
  /** Extra actions at the end of the row (exports). */
  children?: React.ReactNode;
}) {
  const custom = range.kind === "custom";
  return (
    <div className="grid gap-3">
      <nav aria-label="Date range" className="flex flex-wrap items-center gap-2">
        {ANALYTICS_PRESETS.map((preset) => {
          const current = range.kind === "preset" && range.preset === preset;
          const query = rangeQuery({ kind: "preset", preset });
          return (
            <Link
              key={preset}
              href={query ? `/admin?${query}` : "/admin"}
              aria-current={current ? "page" : undefined}
              className={cn(chip, current && chipActive)}
            >
              {ANALYTICS_PRESET_LABEL[preset]}
            </Link>
          );
        })}
        <details className="group" open={custom}>
          <summary
            className={cn(
              chip,
              "inline-flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden",
              custom && chipActive,
            )}
            aria-current={custom ? "page" : undefined}
          >
            <CalendarIcon className="size-3.5" aria-hidden /> Custom
          </summary>
        </details>
        {children && <div className="ml-auto flex flex-wrap gap-1">{children}</div>}
      </nav>
      <form
        action="/admin"
        method="get"
        aria-label="Custom date range"
        className={cn(
          "hidden flex-wrap items-end gap-3 rounded-lg border p-3",
          // Shown while the "Custom" disclosure is open (CSS only).
          "[nav:has(details[open])+&]:flex",
        )}
      >
        <input type="hidden" name="range" value="custom" />
        <div className="grid gap-1">
          <Label htmlFor="range-from">From</Label>
          <Input
            id="range-from"
            name="from"
            type="date"
            required
            max={today}
            defaultValue={custom ? range.from : undefined}
            className="w-40"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="range-to">To</Label>
          <Input
            id="range-to"
            name="to"
            type="date"
            required
            max={today}
            defaultValue={custom ? range.to : today}
            className="w-40"
          />
        </div>
        <Button type="submit" size="sm">
          Apply
        </Button>
        <p className="w-full text-xs text-muted-foreground">
          Up to two years. Both days are included; days are UTC.
        </p>
      </form>
    </div>
  );
}

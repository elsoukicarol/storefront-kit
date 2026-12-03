"use client";

import { useEffect, useId, useRef, useState } from "react";

import { formatMoney as formatAmount, toMajorUnits } from "@/lib/money/money";

/**
 * Net sales or orders per hour, day or month as columns. One series at a
 * time, so no legend: the switch above names it. Every value is also in the
 * table view below.
 */

export type SalesPoint = {
  /** ISO date of the bucket start. */
  bucket: string;
  label: string;
  netCents: number;
  orders: number;
  visitors: number;
};

const HEIGHT = 220;
const AXIS_X = 24; // room for x labels under the plot
const PAD_TOP = 12;
const MAX_BAR = 24;
const GAP = 2;

/** Round up to a clean axis maximum: 1, 2, 2.5 or 5 × 10^n. */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * exp >= value) return step * exp;
  return 10 * exp;
}

type Metric = "net" | "orders";

/** Whole-number axis for order counts: at least 4, a multiple of 4 so ticks stay whole. */
function orderMax(points: SalesPoint[]): number {
  const top = Math.max(...points.map((p) => p.orders), 0);
  if (top <= 4) return 4;
  const nice = niceMax(top);
  return Math.ceil(nice / 4) * 4;
}

export function SalesChart({
  points,
  currency,
  locale,
  showVisitors = true,
  dateHeading = "Date",
}: {
  points: SalesPoint[];
  currency: string;
  locale: string;
  /** Visitors are counted per day, so hourly charts leave them out. */
  showVisitors?: boolean;
  dateHeading?: string;
}) {
  const formatMoney = (cents: number) => formatAmount(cents, currency, locale);
  const compactMoney = (cents: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(toMajorUnits(cents, currency));
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [metric, setMetric] = useState<Metric>("net");
  const valueOf = (p: SalesPoint) => (metric === "net" ? p.netCents : p.orders);
  const count = (n: number) => new Intl.NumberFormat(locale).format(n);
  const tickLabel = (v: number) =>
    metric === "net"
      ? compactMoney(v)
      : new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(v);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const max = metric === "net" ? niceMax(Math.max(...points.map(valueOf), 0)) : orderMax(points);
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max].filter(
    (t) => metric === "net" || Number.isInteger(t),
  );
  const axisWidth = Math.max(...ticks.map((t) => tickLabel(t).length)) * 7 + 8;
  const plotWidth = Math.max(0, width - axisWidth);
  const slot = points.length ? plotWidth / points.length : 0;
  const bar = Math.max(1, Math.min(MAX_BAR, slot - GAP));
  const plotHeight = HEIGHT - AXIS_X - PAD_TOP;
  const y = (v: number) => PAD_TOP + plotHeight - (v / max) * plotHeight;
  // As many x labels as fit (about 64px each), evenly spaced.
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(plotWidth / 64))));
  const hovered = active === null ? null : points[active];

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div role="group" aria-label="Show" className="flex gap-1">
        {(
          [
            ["net", "Net sales"],
            ["orders", "Orders"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={metric === value}
            onClick={() => setMetric(value)}
            className={
              metric === value
                ? "rounded-md bg-muted px-2.5 py-1 text-sm font-medium"
                : "rounded-md px-2.5 py-1 text-sm text-muted-foreground hover:bg-muted/60"
            }
          >
            {label}
          </button>
        ))}
      </div>
      <div ref={box} className="relative w-full min-w-0" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-labelledby={`${id}-desc`}
            className="block overflow-visible"
          >
            <desc id={`${id}-desc`}>
              Column chart of {metric === "net" ? "net sales" : "orders"}. Use the table below the
              chart to read every value.
            </desc>
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={axisWidth}
                  x2={width}
                  y1={y(t)}
                  y2={y(t)}
                  className="stroke-border"
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text
                  x={axisWidth - 8}
                  y={y(t)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-muted-foreground text-[11px] tabular-nums"
                >
                  {tickLabel(t)}
                </text>
              </g>
            ))}
            {points.map((p, i) => {
              const x = axisWidth + i * slot + (slot - bar) / 2;
              const top = y(valueOf(p));
              const h = PAD_TOP + plotHeight - top;
              const r = Math.min(4, bar / 2, h);
              const base = PAD_TOP + plotHeight;
              // Rounded at the data end, square at the baseline.
              const path =
                h <= 0
                  ? ""
                  : `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${base} Z`;
              return (
                <g key={p.bucket}>
                  {path && (
                    <path d={path} className={active === i ? "fill-primary/80" : "fill-primary"} />
                  )}
                  {/* Hit target: the whole slot, taller than the bar. */}
                  <rect
                    x={axisWidth + i * slot}
                    y={PAD_TOP}
                    width={slot}
                    height={plotHeight}
                    fill="transparent"
                    tabIndex={0}
                    role="img"
                    aria-label={`${p.label}: ${formatMoney(p.netCents)}, ${p.orders} orders`}
                    className="outline-none focus-visible:stroke-ring focus-visible:stroke-2"
                    onPointerEnter={() => setActive(i)}
                    onPointerLeave={() => setActive((a) => (a === i ? null : a))}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive((a) => (a === i ? null : a))}
                  />
                  {i % every === 0 && (
                    <text
                      x={Math.min(
                        Math.max(axisWidth + i * slot + slot / 2, axisWidth + 24),
                        width - 24,
                      )}
                      y={HEIGHT - 6}
                      textAnchor="middle"
                      className="fill-muted-foreground text-[11px]"
                    >
                      {p.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {hovered && active !== null && width > 0 && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 min-w-36 rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md"
            style={{
              left: Math.min(
                Math.max(0, axisWidth + active * slot + slot / 2 - 72),
                Math.max(0, width - 150),
              ),
              top: Math.max(0, y(valueOf(hovered)) - 64),
            }}
          >
            <p className="font-semibold">
              {metric === "net"
                ? formatMoney(hovered.netCents)
                : `${count(hovered.orders)} order${hovered.orders === 1 ? "" : "s"}`}
            </p>
            <p className="text-xs text-muted-foreground">
              {hovered.label} ·{" "}
              {metric === "net"
                ? `${count(hovered.orders)} order${hovered.orders === 1 ? "" : "s"}`
                : formatMoney(hovered.netCents)}
            </p>
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Show as table</summary>
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-1 font-medium">{dateHeading}</th>
                <th className="py-1 text-right font-medium">Net sales</th>
                <th className="py-1 text-right font-medium">Orders</th>
                {showVisitors && <th className="py-1 text-right font-medium">Visitors</th>}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.bucket} className="border-b last:border-0">
                  <td className="py-1">{p.label}</td>
                  <td className="py-1 text-right tabular-nums">{formatMoney(p.netCents)}</td>
                  <td className="py-1 text-right tabular-nums">{p.orders}</td>
                  {showVisitors && <td className="py-1 text-right tabular-nums">{p.visitors}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

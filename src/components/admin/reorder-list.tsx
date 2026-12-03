"use client";

import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { moveItem } from "@/lib/catalog/admin";

/**
 * A list ordered by hand: drag a row by its handle, or use the arrow buttons
 * (keyboard and screen-reader friendly). The parent owns the order.
 */
export function ReorderList<T extends { id: string }>({
  label,
  items,
  onChange,
  render,
  nameOf,
  onRemove,
  empty,
}: {
  label: string;
  items: T[];
  onChange: (items: T[]) => void;
  render: (item: T) => React.ReactNode;
  nameOf: (item: T) => string;
  onRemove?: (item: T) => void;
  empty?: React.ReactNode;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");

  function move(from: number, to: number) {
    if (to < 0 || to >= items.length || from === to) return;
    onChange(moveItem(items, from, to));
    setAnnouncement(`${nameOf(items[from]!)} moved to position ${to + 1} of ${items.length}.`);
  }

  if (items.length === 0) {
    return <div className="rounded-md border px-3 py-6 text-sm text-muted-foreground">{empty}</div>;
  }

  return (
    <>
      <ol aria-label={label} className="divide-y rounded-md border">
        {items.map((item, i) => (
          <li
            key={item.id}
            draggable
            onDragStart={(e) => {
              setDragIndex(i);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => {
              setDragIndex(null);
              setOverIndex(null);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (overIndex !== i) setOverIndex(i);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIndex !== null) move(dragIndex, i);
              setDragIndex(null);
              setOverIndex(null);
            }}
            className={cn(
              "flex items-center gap-2 bg-background px-2 py-1.5 text-sm",
              dragIndex === i && "opacity-50",
              overIndex === i && dragIndex !== null && dragIndex !== i && "bg-muted",
            )}
          >
            <GripVerticalIcon
              className="size-4 shrink-0 cursor-grab text-muted-foreground"
              aria-hidden
            />
            <span className="w-6 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">{render(item)}</div>
            <div className="flex shrink-0 gap-0.5">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Move ${nameOf(item)} up`}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUpIcon />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Move ${nameOf(item)} down`}
                disabled={i === items.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDownIcon />
              </Button>
              {onRemove && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${nameOf(item)}`}
                  onClick={() => onRemove(item)}
                >
                  <XIcon />
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}

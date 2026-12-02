"use client";

import { SearchIcon, XIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ToolbarFilter = {
  name: string;
  label: string;
  options: { value: string; label: string }[];
};

/**
 * Search box + filter dropdowns that write to the URL, so filtered views can be
 * bookmarked and shared. Changing anything goes back to page 1.
 */
export function TableToolbar({
  filters = [],
  placeholder = "Search",
  children,
}: {
  filters?: ToolbarFilter[];
  placeholder?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  const onSearch = (value: string) => {
    setQ(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => update({ q: value.trim() || null }), 300);
  };

  const active = filters.some((f) => searchParams.get(f.name)) || Boolean(searchParams.get("q"));

  return (
    <div
      className={cn("flex flex-wrap items-center gap-2 border-b p-3", pending && "opacity-70")}
      aria-busy={pending}
    >
      <div className="relative min-w-48 flex-1">
        <SearchIcon
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="h-9 pl-8"
        />
      </div>
      {filters.map((f) => (
        <select
          key={f.name}
          aria-label={f.label}
          value={searchParams.get(f.name) ?? ""}
          onChange={(e) => update({ [f.name]: e.target.value || null })}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
        >
          <option value="">{f.label}: all</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ))}
      {active && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setQ("");
            update({ q: null, ...Object.fromEntries(filters.map((f) => [f.name, null])) });
          }}
        >
          <XIcon /> Clear
        </Button>
      )}
      {children}
    </div>
  );
}

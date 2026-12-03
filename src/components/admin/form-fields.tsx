"use client";

import { SearchIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Shared bits for admin forms. */

export const SELECT = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

/** Debounced search box with a results list (customers, products). */
export function SearchPicker<T>({
  label,
  placeholder,
  search,
  render,
  onPick,
  keyOf,
}: {
  label: string;
  placeholder: string;
  search: (q: string) => Promise<T[]>;
  render: (item: T) => React.ReactNode;
  onPick: (item: T) => void;
  keyOf: (item: T) => string;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<T[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const searchRef = useRef(search);
  useEffect(() => {
    searchRef.current = search;
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="relative">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        id={id}
        type="search"
        autoComplete="off"
        value={q}
        placeholder={placeholder}
        className="pl-8"
        onChange={(e) => {
          const value = e.target.value;
          setQ(value);
          clearTimeout(timer.current);
          if (value.trim().length < 2) {
            setResults(null);
            return;
          }
          timer.current = setTimeout(async () => setResults(await searchRef.current(value)), 250);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setResults(null);
        }}
      />
      {results && (
        <ul
          role="listbox"
          aria-label={`${label} results`}
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {results.length === 0 ? (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">No matches</li>
          ) : (
            results.map((item) => (
              <li key={keyOf(item)} role="option" aria-selected={false}>
                <button
                  type="button"
                  className="w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    onPick(item);
                    setQ("");
                    setResults(null);
                  }}
                >
                  {render(item)}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/** Stable ids for error messages, unique per component instance: errorId("items.0.label"). */
export function useErrorIds() {
  const base = useId();
  return (key: string) => `${base}-${key.replace(/[^\w-]/g, "-")}-error`;
}

export function Field({
  label,
  error,
  children,
  className,
}: {
  label: string;
  error?: string;
  /** Render the control with this id, and `aria-describedby` so the error is read with it. */
  children: (id: string, describedBy: string | undefined) => React.ReactNode;
  className?: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={`grid gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      {children(id, error ? errorId : undefined)}
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

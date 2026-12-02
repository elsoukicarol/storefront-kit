"use client";

import { XIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Date and total range for the order list. Applied with a button (typing a
 * date shouldn't reload the table on every keystroke); written to the URL.
 */
export function OrderRangeFilters({ currencySymbol }: { currencySymbol: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState({
    from: searchParams.get("from") ?? "",
    to: searchParams.get("to") ?? "",
    min: searchParams.get("min") ?? "",
    max: searchParams.get("max") ?? "",
  });
  const active = ["from", "to", "min", "max"].some((k) => searchParams.get(k));

  const apply = (next: typeof values) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v.trim()) params.set(k, v.trim());
      else params.delete(k);
    }
    params.delete("page");
    startTransition(() => router.replace(`${pathname}?${params.toString()}`, { scroll: false }));
  };

  const field = (
    name: keyof typeof values,
    label: string,
    props: React.ComponentProps<"input">,
  ) => (
    <label className="grid gap-1 text-xs text-muted-foreground">
      {label}
      <Input
        {...props}
        value={values[name]}
        onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
        className="h-9 w-full sm:w-36"
      />
    </label>
  );

  return (
    <form
      className="flex flex-wrap items-end gap-2 border-b px-3 py-2"
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        apply(values);
      }}
    >
      {field("from", "From", { type: "date", max: values.to || undefined })}
      {field("to", "To", { type: "date", min: values.from || undefined })}
      {field("min", `Min total (${currencySymbol})`, { inputMode: "decimal", placeholder: "0" })}
      {field("max", `Max total (${currencySymbol})`, { inputMode: "decimal", placeholder: "Any" })}
      <Button type="submit" variant="outline" size="sm" className="h-9" disabled={pending}>
        Apply
      </Button>
      {active && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9"
          onClick={() => {
            const cleared = { from: "", to: "", min: "", max: "" };
            setValues(cleared);
            apply(cleared);
          }}
        >
          <XIcon /> Clear range
        </Button>
      )}
    </form>
  );
}

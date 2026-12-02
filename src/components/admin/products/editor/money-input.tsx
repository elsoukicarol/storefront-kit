"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { minorUnits, toMajorUnits, toMinorUnits } from "@/lib/money/money";

function format(cents: number | null, currency: string): string {
  return cents === null ? "" : toMajorUnits(cents, currency).toFixed(minorUnits(currency));
}

/**
 * Amount in major units ("24.50") that reports integer minor units. Keeps what
 * was typed while editing; tidies the formatting on blur.
 */
export function MoneyInput({
  value,
  onChange,
  currency,
  nullable = false,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: number | null;
  onChange: (cents: number | null) => void;
  currency: string;
  nullable?: boolean;
}) {
  const [text, setText] = useState(() => format(value, currency));
  const [lastValue, setLastValue] = useState(value);
  // Reflect outside changes (e.g. "apply to all") without fighting the user's typing.
  if (value !== lastValue) {
    setLastValue(value);
    const parsed = text.trim() === "" ? null : toMinorUnits(Number(text), currency);
    if (parsed !== value) setText(format(value, currency));
  }
  const digits = minorUnits(currency);
  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const next = e.target.value.replace(",", ".");
        setText(next);
        if (next.trim() === "") {
          onChange(nullable ? null : 0);
          return;
        }
        const n = Number(next);
        if (Number.isFinite(n) && n >= 0) onChange(toMinorUnits(n, currency));
      }}
      onBlur={(e) => {
        if (text.trim() !== "" && Number.isFinite(Number(text))) setText(format(value, currency));
        props.onBlur?.(e);
      }}
      placeholder={props.placeholder ?? (nullable ? "—" : (0).toFixed(digits))}
    />
  );
}

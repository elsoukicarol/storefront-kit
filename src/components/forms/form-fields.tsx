"use client";

import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";
import { useId } from "react";
import { useFormStatus } from "react-dom";

import { cn } from "cn";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Label + input + hint/error, wired up with aria-describedby / aria-invalid. */
export function TextField({
  label,
  error,
  hint,
  className,
  ...props
}: React.ComponentProps<typeof Input> & {
  label: string;
  name: string;
  error?: string;
  hint?: string;
}) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {!props.required && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </Label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className="h-10"
        {...props}
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Native checkbox: works without JavaScript and submits "on" like any form. */
export function CheckboxField({
  label,
  className,
  ...props
}: React.ComponentProps<"input"> & { label: React.ReactNode; name: string }) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 rounded border-input accent-primary"
        {...props}
      />
      <Label htmlFor={id} className="leading-snug font-normal">
        {label}
      </Label>
    </div>
  );
}

export function SubmitButton({
  children,
  pendingText,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      size="lg"
      className={cn("h-10", className)}
      disabled={pending || props.disabled}
      {...props}
    >
      {pending ? (pendingText ?? "Please wait…") : children}
    </Button>
  );
}

/** Form-level success or error message, announced to screen readers. */
export function FormMessage({ ok, message }: { ok?: boolean; message?: string }) {
  if (!message) return null;
  return (
    <Alert variant={ok ? "default" : "destructive"} role={ok ? "status" : "alert"}>
      {ok ? <CircleCheckIcon /> : <CircleAlertIcon />}
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

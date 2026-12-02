"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { subscribeToNewsletterAction, type ActionResult } from "@/server/actions/storefront";

export function NewsletterForm({ id = "newsletter" }: { id?: string }) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    subscribeToNewsletterAction,
    null,
  );
  return (
    <form action={formAction} className="flex w-full max-w-md flex-col gap-2" noValidate>
      <div className="flex gap-2">
        <label htmlFor={`${id}-email`} className="sr-only">
          Email address
        </label>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          aria-describedby={`${id}-status`}
          aria-invalid={state?.ok === false || undefined}
          className="bg-background text-foreground"
        />
        {/* Honeypot for bots; hidden from people and assistive tech. */}
        <input
          type="text"
          name="company"
          tabIndex={-1}
          autoComplete="off"
          className="hidden"
          aria-hidden
        />
        <Button type="submit" disabled={pending}>
          {pending ? "Joining…" : "Subscribe"}
        </Button>
      </div>
      <p id={`${id}-status`} role="status" className="min-h-5 text-sm">
        {state?.message}
      </p>
    </form>
  );
}

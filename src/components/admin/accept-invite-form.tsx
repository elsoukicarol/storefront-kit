"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton, TextField } from "@/components/forms/form-fields";
import { PASSWORD_MIN } from "@/lib/account/schemas";
import type { FormState } from "@/server/actions/auth";
import { acceptInviteAction } from "@/server/actions/invite";

const initial: FormState = {};

export function AcceptInviteForm({
  token,
  email,
  mode,
}: {
  token: string;
  email: string;
  mode: "new" | "existing";
}) {
  const [state, action] = useActionState(acceptInviteAction, initial);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage ok={state.ok} message={state.message} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="mode" value={mode} />
      {mode === "new" && (
        <>
          <TextField label="Email" name="email" value={email} readOnly disabled required />
          <TextField
            label="Your name"
            name="name"
            autoComplete="name"
            required
            defaultValue={state.values?.name}
            error={state.errors?.name}
          />
          <TextField
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN}
            hint={`At least ${PASSWORD_MIN} characters.`}
            error={state.errors?.password}
          />
        </>
      )}
      <SubmitButton pendingText="Joining…">
        {mode === "new" ? "Create account and join" : "Accept invitation"}
      </SubmitButton>
    </form>
  );
}

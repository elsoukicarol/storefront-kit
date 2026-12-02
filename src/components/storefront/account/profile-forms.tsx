"use client";

import { useActionState } from "react";

import {
  CheckboxField,
  FormMessage,
  SubmitButton,
  TextField,
} from "@/components/forms/form-fields";
import { PASSWORD_MIN } from "@/lib/account/schemas";
import { changePasswordAction, updateProfileAction } from "@/server/actions/account";
import type { FormState } from "@/server/actions/auth";

export function ProfileForm({
  profile,
}: {
  profile: { name: string | null; email: string; phone: string | null; marketingConsent: boolean };
}) {
  const [state, action] = useActionState(updateProfileAction, {} as FormState);
  return (
    <form action={action} className="grid max-w-lg gap-4" noValidate>
      <FormMessage ok={state.ok} message={state.message} />
      <TextField
        label="Name"
        name="name"
        autoComplete="name"
        required
        defaultValue={state.values?.name ?? profile.name ?? ""}
        error={state.errors?.name}
      />
      <TextField
        label="Email"
        name="email"
        type="email"
        value={profile.email}
        readOnly
        disabled
        required
        hint="Contact us if you need to change the email on your account."
      />
      <TextField
        label="Phone"
        name="phone"
        type="tel"
        autoComplete="tel"
        defaultValue={state.values?.phone ?? profile.phone ?? ""}
        error={state.errors?.phone}
      />
      <CheckboxField
        name="marketingConsent"
        label="Email me about new products and offers."
        defaultChecked={profile.marketingConsent}
      />
      <SubmitButton className="justify-self-start" pendingText="Saving…">
        Save changes
      </SubmitButton>
    </form>
  );
}

export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const [state, action] = useActionState(changePasswordAction, {} as FormState);
  return (
    <form action={action} className="grid max-w-lg gap-4" noValidate>
      <FormMessage ok={state.ok} message={state.message} />
      {hasPassword && (
        <TextField
          label="Current password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          error={state.errors?.currentPassword}
        />
      )}
      <TextField
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN}
        hint={`At least ${PASSWORD_MIN} characters.`}
        error={state.errors?.newPassword}
      />
      <TextField
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        required
        error={state.errors?.confirmPassword}
      />
      <SubmitButton className="justify-self-start" pendingText="Saving…">
        {hasPassword ? "Change password" : "Set password"}
      </SubmitButton>
    </form>
  );
}

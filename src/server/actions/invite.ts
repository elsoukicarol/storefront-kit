"use server";

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { fieldErrors, passwordSchema } from "@/lib/account/schemas";
import { UserFacingError } from "@/server/admin/action";
import { acceptInvite } from "@/server/admin/staff/service";
import { signIn } from "@/server/auth/auth";
import { hashPassword } from "@/server/auth/password";
import { getCurrentUser } from "@/server/auth/session";
import { AUTH_LIMITS, clientIp, consume, rateLimitKey } from "@/server/providers/rate-limit";

import type { FormState } from "./auth";

const newAccountSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100),
  password: passwordSchema,
});

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/** Accept a staff invitation: as the signed-in user, or by creating the account. */
export async function acceptInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = text(formData, "token");
  const ip = clientIp(await headers());
  if (!(await consume(rateLimitKey("invite:ip", ip), AUTH_LIMITS.signUpPerIp))) {
    return { message: "Too many attempts. Please try again later." };
  }

  const user = await getCurrentUser();
  try {
    if (formData.get("mode") === "existing") {
      if (!user) return { message: "Please sign in first." };
      await acceptInvite(token, { existingUserId: user.id });
    } else {
      const values = { name: text(formData, "name") };
      const parsed = newAccountSchema.safeParse({
        ...values,
        password: text(formData, "password"),
      });
      if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
      const { email } = await acceptInvite(token, {
        name: parsed.data.name,
        passwordHash: await hashPassword(parsed.data.password),
      });
      try {
        await signIn("credentials", { email, password: parsed.data.password, redirect: false });
      } catch (error) {
        if (error instanceof AuthError) redirect("/sign-in?callbackUrl=/admin");
        throw error;
      }
    }
  } catch (error) {
    if (error instanceof UserFacingError) return { message: error.message };
    throw error;
  }
  redirect("/admin?welcome=1");
}

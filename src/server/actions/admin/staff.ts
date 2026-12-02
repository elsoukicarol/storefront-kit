"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { emailSchema } from "@/lib/account/schemas";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import { changeStaff, inviteStaff, revokeInvite, STAFF_ROLES } from "@/server/admin/staff/service";

const inviteSchema = z.object({ email: emailSchema, role: z.enum(STAFF_ROLES) });

export async function inviteStaffAction(input: unknown): Promise<ActionResult> {
  return withPermission("staff.manage", async (user) => {
    const parsed = inviteSchema.safeParse(input);
    if (!parsed.success) {
      throw new UserFacingError("Check the email address.", {
        email: "Enter a valid email address.",
      });
    }
    await inviteStaff(parsed.data.email, parsed.data.role, user);
    refresh();
    return undefined;
  });
}

export async function revokeInviteAction(id: string): Promise<ActionResult> {
  return withPermission("staff.manage", async (user) => {
    await revokeInvite(z.string().min(1).max(64).parse(id), user);
    refresh();
    return undefined;
  });
}

const changeSchema = z.object({
  userId: z.string().min(1).max(64),
  change: z.discriminatedUnion("type", [
    z.object({ type: z.literal("changeRole"), role: z.enum(STAFF_ROLES) }),
    z.object({ type: z.literal("deactivate") }),
    z.object({ type: z.literal("reactivate") }),
  ]),
});

export async function changeStaffAction(input: unknown): Promise<ActionResult> {
  return withPermission("staff.manage", async (user) => {
    const parsed = changeSchema.safeParse(input);
    if (!parsed.success) throw new UserFacingError("Invalid request.");
    await changeStaff(parsed.data.userId, parsed.data.change, user);
    refresh();
    return undefined;
  });
}

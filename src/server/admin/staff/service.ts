import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { after } from "next/server";

import { StaffInviteEmail, staffInviteSubject } from "@/emails/staff-invite";
import { checkStaffChange, type Role, type StaffChange } from "@/lib/permissions/permissions";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getEmailBrand, sendEmail } from "@/server/email/send";
import { env } from "@/server/env";

export const STAFF_ROLES = ["STAFF", "ADMIN", "OWNER"] as const satisfies readonly Role[];
export type StaffRole = (typeof STAFF_ROLES)[number];
export const INVITE_TTL_DAYS = 7;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

// ───────────────────────── Queries ─────────────────────────

export async function listStaff() {
  const [members, invites] = await Promise.all([
    db.user.findMany({
      where: { role: { in: [...STAFF_ROLES] } },
      orderBy: [{ isActive: "desc" }, { role: "desc" }, { email: "asc" }],
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    }),
    db.staffInvite.findMany({
      where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
    }),
  ]);
  return { members, invites };
}

// ───────────────────────── Invites ─────────────────────────

export async function inviteStaff(email: string, role: StaffRole, actor: CurrentUser) {
  if (role === "OWNER" && actor.role !== "OWNER") {
    throw new UserFacingError("Only an owner can invite another owner.", {
      role: "Only an owner can invite another owner.",
    });
  }
  const existing = await db.user.findUnique({
    where: { email },
    select: { role: true, isActive: true },
  });
  if (existing && existing.role !== "CUSTOMER") {
    const message = existing.isActive
      ? "This person is already on the team."
      : "This person has a deactivated staff account. Reactivate it instead.";
    throw new UserFacingError(message, { email: message });
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000);
  await db.$transaction(async (tx) => {
    // One live invite per email: a new one replaces the old link.
    await tx.staffInvite.updateMany({
      where: { email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const invite = await tx.staffInvite.create({
      data: { email, role, tokenHash: hash(token), invitedById: actor.id, expiresAt },
    });
    await audit(
      actor,
      {
        action: "staff.invite",
        entityType: "staffInvite",
        entityId: invite.id,
        summary: `Invited ${email} as ${role.toLowerCase()}`,
      },
      tx,
    );
  });

  const url = `${env().NEXT_PUBLIC_SITE_URL}/invite/${token}`;
  after(async () => {
    const brand = await getEmailBrand();
    await sendEmail({
      to: email,
      subject: staffInviteSubject(brand),
      react: StaffInviteEmail({
        brand,
        invitedBy: actor.name ?? actor.email,
        role,
        url,
        expiresInDays: INVITE_TTL_DAYS,
      }),
    });
  });
}

export async function revokeInvite(id: string, actor: CurrentUser) {
  const invite = await db.staffInvite.findUnique({ where: { id } });
  if (!invite || invite.acceptedAt || invite.revokedAt)
    throw new UserFacingError("That invitation is no longer pending.");
  if (invite.role === "OWNER" && actor.role !== "OWNER")
    throw new UserFacingError("Only an owner can revoke an owner invitation.");
  await db.$transaction(async (tx) => {
    await tx.staffInvite.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit(
      actor,
      {
        action: "staff.revokeInvite",
        entityType: "staffInvite",
        entityId: id,
        summary: `Revoked the invitation for ${invite.email}`,
      },
      tx,
    );
  });
}

export type InviteDetails = { id: string; email: string; role: Role; hasAccount: boolean };

/** A pending, unexpired invite for this token, or null. */
export async function findInvite(token: string): Promise<InviteDetails | null> {
  if (!token || token.length > 100) return null;
  const invite = await db.staffInvite.findUnique({ where: { tokenHash: hash(token) } });
  if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt <= new Date())
    return null;
  const user = await db.user.findUnique({ where: { email: invite.email }, select: { id: true } });
  return { id: invite.id, email: invite.email, role: invite.role, hasAccount: Boolean(user) };
}

/**
 * Use up an invite and give the account its role. Claimed with a conditional
 * update, so a link clicked twice can't be used twice.
 */
export async function acceptInvite(
  token: string,
  account: { existingUserId: string } | { name: string; passwordHash: string },
): Promise<{ email: string; role: Role }> {
  return db.$transaction(async (tx) => {
    const invite = await tx.staffInvite.findUnique({ where: { tokenHash: hash(token) } });
    const claimed = invite
      ? await tx.staffInvite.updateMany({
          where: {
            id: invite.id,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: { acceptedAt: new Date() },
        })
      : { count: 0 };
    if (!invite || claimed.count !== 1)
      throw new UserFacingError("This invitation has expired or was already used.");

    let user;
    if ("existingUserId" in account) {
      user = await tx.user.findUnique({ where: { id: account.existingUserId } });
      if (!user || user.email !== invite.email)
        throw new UserFacingError(`Sign in as ${invite.email} to accept this invitation.`);
      user = await tx.user.update({
        where: { id: user.id },
        data: { role: invite.role, isActive: true },
      });
    } else {
      if (await tx.user.findUnique({ where: { email: invite.email }, select: { id: true } })) {
        throw new UserFacingError(
          `There's already an account for ${invite.email}. Sign in to accept.`,
        );
      }
      user = await tx.user.create({
        data: {
          email: invite.email,
          name: account.name,
          passwordHash: account.passwordHash,
          role: invite.role,
          // They received the invite at this address, which proves they own it.
          emailVerified: new Date(),
        },
      });
    }
    await audit(
      { id: user.id, email: user.email },
      {
        action: "staff.join",
        entityType: "user",
        entityId: user.id,
        summary: `${user.email} joined as ${invite.role.toLowerCase()}`,
      },
      tx,
    );
    return { email: user.email, role: invite.role };
  });
}

// ───────────────────────── Role & status ─────────────────────────

export async function changeStaff(targetId: string, change: StaffChange, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    // Lock owners so two owners can't demote each other at the same moment.
    await tx.$queryRaw`SELECT id FROM "User" WHERE role = 'OWNER' FOR UPDATE`;
    const target = await tx.user.findUnique({
      where: { id: targetId },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!target || target.role === "CUSTOMER")
      throw new UserFacingError("That staff member no longer exists.");
    const activeOwnerCount = await tx.user.count({ where: { role: "OWNER", isActive: true } });
    const check = checkStaffChange(change, { actor, target, activeOwnerCount });
    if (!check.ok) throw new UserFacingError(check.reason);

    if (change.type === "changeRole") {
      if (change.role === "CUSTOMER") throw new UserFacingError("Pick a staff role.");
      if (change.role === target.role) return;
      await tx.user.update({ where: { id: target.id }, data: { role: change.role } });
      await audit(
        actor,
        {
          action: "staff.role",
          entityType: "user",
          entityId: target.id,
          summary: `Changed ${target.email} from ${target.role.toLowerCase()} to ${change.role.toLowerCase()}`,
          diff: { role: [target.role, change.role] },
        },
        tx,
      );
    } else {
      const active = change.type === "reactivate";
      if (active === target.isActive) return;
      await tx.user.update({
        where: { id: target.id },
        // Deactivation signs them out everywhere straight away.
        data: { isActive: active, ...(active ? {} : { sessionVersion: { increment: 1 } }) },
      });
      await audit(
        actor,
        {
          action: active ? "staff.reactivate" : "staff.deactivate",
          entityType: "user",
          entityId: target.id,
          summary: `${active ? "Reactivated" : "Deactivated"} ${target.email}`,
        },
        tx,
      );
    }
  });
}

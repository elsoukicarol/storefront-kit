"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  changeStaffAction,
  inviteStaffAction,
  revokeInviteAction,
} from "@/server/actions/admin/staff";

type StaffRole = "STAFF" | "ADMIN" | "OWNER";
const ROLE_HELP: Record<StaffRole, string> = {
  STAFF: "Products, inventory, orders and customers. No settings or reports.",
  ADMIN: "Everything except staff management and payment settings.",
  OWNER: "Everything, including staff and payments.",
};

export type StaffMemberRow = {
  id: string;
  email: string;
  name: string | null;
  role: StaffRole;
  isActive: boolean;
  lastLogin: string | null;
};
export type InviteRow = { id: string; email: string; role: StaffRole; expires: string };

export function InviteForm({ actorIsOwner }: { actorIsOwner: boolean }) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("STAFF");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const roles: StaffRole[] = actorIsOwner ? ["STAFF", "ADMIN", "OWNER"] : ["STAFF", "ADMIN"];
  return (
    <form
      className="grid gap-3 p-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await inviteStaffAction({ email, role });
          if (result.ok) {
            toast.success(`Invitation sent to ${email}.`);
            setEmail("");
          } else {
            setError(result.fieldErrors?.email ?? result.fieldErrors?.role ?? null);
            toast.error(result.error);
          }
        });
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-email`}>Email</Label>
        <Input
          id={`${id}-email`}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-email-error` : undefined}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-role`}>Role</Label>
        <select
          id={`${id}-role`}
          value={role}
          onChange={(e) => setRole(e.target.value as StaffRole)}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
        >
          {roles.map((r) => (
            <option key={r} value={r}>
              {r.charAt(0) + r.slice(1).toLowerCase()}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" disabled={pending || !email}>
        {pending ? "Sending…" : "Send invite"}
      </Button>
      <p className="text-xs text-muted-foreground sm:col-span-3">
        {error ? (
          <span id={`${id}-email-error`} className="text-destructive">
            {error}
          </span>
        ) : (
          ROLE_HELP[role]
        )}
      </p>
    </form>
  );
}

export function StaffTable({
  members,
  actor,
}: {
  members: StaffMemberRow[];
  actor: { id: string; isOwner: boolean };
}) {
  const [pending, startTransition] = useTransition();
  const change = (
    userId: string,
    change:
      { type: "changeRole"; role: StaffRole } | { type: "deactivate" } | { type: "reactivate" },
    success: string,
  ) =>
    new Promise<void>((resolve) =>
      startTransition(async () => {
        const result = await changeStaffAction({ userId, change });
        if (result.ok) toast.success(success);
        else toast.error(result.error);
        resolve();
      }),
    );

  return (
    <ul className="divide-y text-sm">
      {members.map((m) => {
        const self = m.id === actor.id;
        const locked = self || (m.role === "OWNER" && !actor.isOwner);
        return (
          <li
            key={m.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
            data-testid="staff-row"
          >
            <div className="min-w-48 flex-1">
              <p className="font-medium break-all">
                {m.name ?? m.email} {self && <span className="text-muted-foreground">(you)</span>}
              </p>
              <p className="break-all text-muted-foreground">{m.email}</p>
              <p className="text-xs text-muted-foreground">
                Last sign-in: {m.lastLogin ?? "never"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {locked || !m.isActive ? (
                <span>{m.role.charAt(0) + m.role.slice(1).toLowerCase()}</span>
              ) : (
                <select
                  aria-label={`Role of ${m.email}`}
                  value={m.role}
                  disabled={pending}
                  onChange={(e) =>
                    change(
                      m.id,
                      { type: "changeRole", role: e.target.value as StaffRole },
                      `${m.email} is now ${e.target.value.toLowerCase()}.`,
                    )
                  }
                  className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                >
                  {(actor.isOwner ? ["STAFF", "ADMIN", "OWNER"] : ["STAFF", "ADMIN"]).map((r) => (
                    <option key={r} value={r}>
                      {r.charAt(0) + r.slice(1).toLowerCase()}
                    </option>
                  ))}
                </select>
              )}
              {!m.isActive && <Badge variant="outline">Deactivated</Badge>}
            </div>
            <div className="w-28 text-right">
              {!locked &&
                (m.isActive ? (
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" variant="outline" disabled={pending}>
                        Deactivate
                      </Button>
                    }
                    title={`Deactivate ${m.email}?`}
                    description="They are signed out straight away and can't sign in to the admin until reactivated. Their past actions stay in the audit log."
                    confirmLabel="Deactivate"
                    onConfirm={() =>
                      change(m.id, { type: "deactivate" }, `${m.email} was deactivated.`)
                    }
                  />
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      change(m.id, { type: "reactivate" }, `${m.email} was reactivated.`)
                    }
                  >
                    Reactivate
                  </Button>
                ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function InviteList({ invites }: { invites: InviteRow[] }) {
  const [pending, startTransition] = useTransition();
  return (
    <ul className="divide-y">
      {invites.map((i) => (
        <li
          key={i.id}
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
          data-testid="invite-row"
        >
          <div>
            <p className="font-medium">{i.email}</p>
            <p className="text-muted-foreground">
              {i.role.charAt(0) + i.role.slice(1).toLowerCase()} · expires {i.expires}
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await revokeInviteAction(i.id);
                if (result.ok) toast.success("Invitation revoked.");
                else toast.error(result.error);
              })
            }
          >
            Revoke
          </Button>
        </li>
      ))}
    </ul>
  );
}

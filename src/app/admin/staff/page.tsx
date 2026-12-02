import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminPageHeader, Panel } from "@/components/admin/page";
import {
  InviteForm,
  InviteList,
  StaffTable,
  type InviteRow,
  type StaffMemberRow,
} from "@/components/admin/staff/staff-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { listStaff } from "@/server/admin/staff/service";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Staff" };

async function Staff() {
  const user = await requirePermission("staff.manage", "/admin/staff");
  const [{ members, invites }, brand] = await Promise.all([listStaff(), getBrand()]);
  const date = new Intl.DateTimeFormat(brand.currency.locale, { dateStyle: "medium" });
  return (
    <>
      <AdminPageHeader
        title="Staff"
        description="Who can sign in to the admin, and what they can do."
      />
      <div className="grid gap-6">
        <Panel
          title="Invite someone"
          description="They get an email with a link to set up their access. Links expire after 7 days."
        >
          <InviteForm actorIsOwner={user.role === "OWNER"} />
        </Panel>
        {invites.length > 0 && (
          <Panel title="Pending invitations">
            <InviteList
              invites={invites.map((i) => ({
                id: i.id,
                email: i.email,
                role: i.role as InviteRow["role"],
                expires: date.format(i.expiresAt),
              }))}
            />
          </Panel>
        )}
        <Panel title="Team">
          <StaffTable
            actor={{ id: user.id, isOwner: user.role === "OWNER" }}
            members={members.map((m) => ({
              id: m.id,
              email: m.email,
              name: m.name,
              role: m.role as StaffMemberRow["role"],
              isActive: m.isActive,
              lastLogin: m.lastLoginAt ? date.format(m.lastLoginAt) : null,
            }))}
          />
        </Panel>
      </div>
    </>
  );
}

export default function StaffPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Staff />
    </Suspense>
  );
}

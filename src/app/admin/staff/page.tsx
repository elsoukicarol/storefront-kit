import { AdminPlaceholder } from "@/components/admin/placeholder";

export const metadata = { title: "Staff" };

export default function AdminStaff() {
  return (
    <AdminPlaceholder
      permission="staff.manage"
      path="/admin/staff"
      title="Staff"
      phase="Phase 5a"
    />
  );
}

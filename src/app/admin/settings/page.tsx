import { AdminPlaceholder } from "@/components/admin/placeholder";

export const metadata = { title: "Settings" };

export default function AdminSettings() {
  return (
    <AdminPlaceholder
      permission="settings.manage"
      path="/admin/settings"
      title="Settings"
      phase="Phase 5b–5c"
    />
  );
}

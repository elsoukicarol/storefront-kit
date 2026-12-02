import { Suspense } from "react";

import { permissionsFor, type Permission } from "@/lib/permissions/permissions";
import { requirePermission } from "@/server/auth/session";

async function Guarded({
  permission,
  path,
  title,
  phase,
}: {
  permission: Permission;
  path: string;
  title: string;
  phase: string;
}) {
  const user = await requirePermission(permission, path);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground">
          Signed in as {user.email} ({user.role.toLowerCase()}). This section arrives in {phase}.
        </p>
      </div>
      <details className="rounded-lg border p-4 text-sm">
        <summary className="cursor-pointer font-medium">Your permissions</summary>
        <ul className="mt-3 grid gap-1 font-mono text-xs sm:grid-cols-2" data-testid="permissions">
          {permissionsFor(user.role).map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Temporary admin page: enforces its permission and shows who you are. */
export function AdminPlaceholder(props: {
  permission: Permission;
  path: string;
  title: string;
  phase: string;
}) {
  return (
    <Suspense fallback={<div className="h-24 animate-pulse rounded-lg bg-muted" />}>
      <Guarded {...props} />
    </Suspense>
  );
}

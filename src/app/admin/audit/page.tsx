import { HistoryIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageHeader, EmptyState, Panel, TablePagination } from "@/components/admin/page";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { parseTableParams } from "@/lib/admin/table-params";
import { AUDIT_ENTITY_TYPES, listAuditLog } from "@/server/admin/audit-queries";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Audit log" };

const PATH = "/admin/audit";
const ENTITY_LABEL: Record<string, string> = {
  product: "Products",
  variant: "Inventory",
  collection: "Collections",
  user: "Staff",
  staffInvite: "Invitations",
  settings: "Settings",
  order: "Orders",
};

function entityHref(type: string, id: string | null): string | null {
  if (!id) return null;
  if (type === "product") return `/admin/products/${id}`;
  if (type === "variant") return `/admin/inventory/${id}`;
  return null;
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "string" ? value : JSON.stringify(value);
}

async function Audit({ searchParams }: PageProps<"/admin/audit">) {
  await requirePermission("audit.view", PATH);
  const raw = await searchParams;
  const params = parseTableParams(raw, {
    sorts: ["date"] as const,
    defaultSort: "date",
    filters: { entityType: AUDIT_ENTITY_TYPES, actor: "any", from: "any", to: "any" },
  });
  const [{ rows, total, actors }, brand] = await Promise.all([
    listAuditLog({ q: params.q, page: params.page, ...params.filters }),
    getBrand(),
  ]);
  const dateTime = new Intl.DateTimeFormat(brand.currency.locale, {
    dateStyle: "medium",
    timeStyle: "medium",
  });

  return (
    <>
      <AdminPageHeader title="Audit log" description="Who changed what in the admin, and when." />
      <Panel>
        <TableToolbar
          placeholder="Search changes"
          filters={[
            {
              name: "entityType",
              label: "Area",
              options: AUDIT_ENTITY_TYPES.map((t) => ({ value: t, label: ENTITY_LABEL[t] ?? t })),
            },
            {
              name: "actor",
              label: "Person",
              options: actors.map((a) => ({ value: a, label: a })),
            },
          ]}
        >
          <form action={PATH} className="flex items-center gap-2 text-sm">
            {Object.entries(params.filters)
              .filter(([k]) => k !== "from" && k !== "to")
              .map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
            {params.q && <input type="hidden" name="q" value={params.q} />}
            <label className="flex items-center gap-1">
              <span className="text-muted-foreground">From</span>
              <Input
                type="date"
                name="from"
                defaultValue={params.filters.from}
                className="h-9 w-36"
              />
            </label>
            <label className="flex items-center gap-1">
              <span className="text-muted-foreground">to</span>
              <Input type="date" name="to" defaultValue={params.filters.to} className="h-9 w-36" />
            </label>
            <button type="submit" className="h-9 rounded-md border px-3 hover:bg-muted">
              Apply
            </button>
          </form>
        </TableToolbar>
        {rows.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon />}
            title="No changes recorded"
            description="Changes made in the admin show up here."
          />
        ) : (
          <ol className="divide-y" data-testid="audit-log">
            {rows.map((r) => {
              const href = entityHref(r.entityType, r.entityId);
              const diff = (r.diff ?? null) as Record<string, [unknown, unknown]> | null;
              return (
                <li key={r.id} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[12rem_1fr]">
                  <div className="text-muted-foreground">
                    <time dateTime={r.createdAt.toISOString()}>{dateTime.format(r.createdAt)}</time>
                    <p className="truncate" title={r.actorEmail}>
                      {r.actorEmail}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p>
                      {href ? (
                        <Link href={href} className="hover:underline">
                          {r.summary}
                        </Link>
                      ) : (
                        r.summary
                      )}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {r.action}
                      {r.ip ? ` · ${r.ip}` : ""}
                    </p>
                    {diff && Object.keys(diff).length > 0 && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-muted-foreground">
                          Show changes
                        </summary>
                        <table className="mt-1 text-xs">
                          <tbody>
                            {Object.entries(diff).map(([field, [before, after]]) => (
                              <tr key={field}>
                                <th className="pr-3 text-left font-medium">{field}</th>
                                <td className="pr-2 break-all text-muted-foreground line-through">
                                  {show(before)}
                                </td>
                                <td className="break-all">{show(after)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <TablePagination path={PATH} params={params} total={total} />
      </Panel>
    </>
  );
}

export default function AuditPage(props: PageProps<"/admin/audit">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Audit {...props} />
    </Suspense>
  );
}

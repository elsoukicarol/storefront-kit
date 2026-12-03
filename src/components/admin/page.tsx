import { ArrowDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ADMIN_PAGE_SIZE, tableHref, type TableParams } from "@/lib/admin/table-params";

export function AdminPageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 space-y-1">
        {back && (
          <Link
            href={back.href}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
          >
            <ChevronLeftIcon className="size-4" aria-hidden />
            {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Column header that sorts the table via the URL (works without JavaScript). */
export function SortHeader<S extends string, F extends string>({
  label,
  sort,
  path,
  params,
  className,
}: {
  label: string;
  sort: S;
  path: string;
  params: TableParams<S, F>;
  className?: string;
}) {
  const active = params.sort === sort;
  const dir =
    active && params.dir === "desc"
      ? "asc"
      : active
        ? "desc"
        : sort === "title" || sort === "product"
          ? "asc"
          : "desc";
  const Icon = params.dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <Link
      href={tableHref(path, params, { sort, dir, page: 1 })}
      className={cn(
        "inline-flex items-center gap-1 hover:text-foreground",
        active && "text-foreground",
        className,
      )}
      aria-label={`Sort by ${label}`}
    >
      {label}
      {active && <Icon className="size-3.5" aria-hidden />}
    </Link>
  );
}

export function TablePagination<S extends string, F extends string>({
  path,
  params,
  total,
}: {
  path: string;
  params: TableParams<S, F>;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const from = total === 0 ? 0 : (params.page - 1) * ADMIN_PAGE_SIZE + 1;
  const to = Math.min(total, params.page * ADMIN_PAGE_SIZE);
  return (
    <div className="flex items-center justify-between gap-4 border-t px-4 py-3 text-sm text-muted-foreground">
      <p>
        {total === 0
          ? "No results"
          : `${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()}`}
      </p>
      <nav aria-label="Pagination" className="flex gap-2">
        <PageButton
          href={params.page > 1 ? tableHref(path, params, { page: params.page - 1 }) : null}
          label="Previous page"
        >
          <ChevronLeftIcon />
        </PageButton>
        <span className="self-center">
          Page {Math.min(params.page, pages)} of {pages}
        </span>
        <PageButton
          href={params.page < pages ? tableHref(path, params, { page: params.page + 1 }) : null}
          label="Next page"
        >
          <ChevronRightIcon />
        </PageButton>
      </nav>
    </div>
  );
}

function PageButton({
  href,
  label,
  children,
}: {
  href: string | null;
  label: string;
  children: React.ReactNode;
}) {
  if (!href) {
    return (
      <Button variant="outline" size="icon-sm" disabled aria-label={label}>
        {children}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="icon-sm">
      <Link href={href} aria-label={label}>
        {children}
      </Link>
    </Button>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      {icon && (
        <div className="rounded-full bg-muted p-3 text-muted-foreground [&_svg]:size-6">{icon}</div>
      )}
      <h2 className="text-lg font-medium">{title}</h2>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}

// Brand tokens only (no fixed palette colors), so badges follow every rebrand.
const STATUS_STYLES: Record<string, string> = {
  Active: "bg-primary/10 text-primary-text",
  Scheduled: "bg-accent text-accent-foreground",
  Draft: "bg-muted text-muted-foreground",
  Archived: "border-border bg-transparent text-muted-foreground",
};

export function StatusBadge({ label }: { label: string }) {
  return (
    <Badge className={cn("font-medium", STATUS_STYLES[label] ?? "bg-muted text-muted-foreground")}>
      {label}
    </Badge>
  );
}

export function StockBadge({
  stock,
  threshold,
  backorder,
}: {
  stock: number;
  threshold: number;
  backorder?: boolean;
}) {
  if (stock <= 0) {
    return (
      <Badge className="bg-destructive text-destructive-foreground">
        {stock < 0 ? `${stock} (backordered)` : backorder ? "0 · backorders on" : "Out of stock"}
      </Badge>
    );
  }
  if (stock <= threshold) {
    return <Badge variant="destructive">{stock} · low</Badge>;
  }
  return <span className="tabular-nums">{stock.toLocaleString()}</span>;
}

export function Panel({
  title,
  description,
  children,
  className,
  actions,
}: {
  title?: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  actions?: React.ReactNode;
}) {
  return (
    <section aria-label={title} className={cn("rounded-lg border bg-background", className)}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-4 border-b px-4 py-3">
          <div>
            {title && <h2 className="font-medium">{title}</h2>}
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Tones map to theme tokens only, like StatusBadge. */
const TONE_STYLES = {
  default: "bg-primary/10 text-primary-text",
  success: "bg-accent text-accent-foreground",
  warning: "border-primary/40 bg-transparent text-foreground",
  danger: "bg-destructive/10 text-destructive",
  muted: "bg-muted text-muted-foreground",
} as const;

export function ToneBadge({
  tone,
  children,
}: {
  tone: keyof typeof TONE_STYLES;
  children: React.ReactNode;
}) {
  return (
    <Badge className={cn("font-medium whitespace-nowrap", TONE_STYLES[tone])}>{children}</Badge>
  );
}

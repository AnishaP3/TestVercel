import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Inbox, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, eyebrow, actions, className }: { title: React.ReactNode; description?: React.ReactNode; eyebrow?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</div> : null}
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function SectionTitle({ children, title, icon: Icon, hint, action, className }: { children?: React.ReactNode; title?: React.ReactNode; icon?: LucideIcon; hint?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)}>
      <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {Icon ? <Icon className="size-4" /> : null}
        {title ?? children}
        {hint ? <span className="font-normal normal-case tracking-normal text-muted-foreground/80">· {hint}</span> : null}
      </h2>
      {action}
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className, compact }: { icon?: LucideIcon; title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-card/40 text-center", compact ? "px-4 py-8" : "px-6 py-14", className)}>
      <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", message, retry, className }: { title?: string; message?: string; retry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center rounded-xl border border-destructive/40 bg-destructive/5 px-6 py-10 text-center", className)}>
      <AlertTriangle className="mb-3 size-6 text-red-300" />
      <h3 className="text-sm font-semibold">{title}</h3>
      {message ? <p className="mt-1 max-w-md text-sm text-muted-foreground">{message}</p> : null}
      {retry ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={retry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/** Shown when the API is unreachable from a server component. */
export function ApiOffline({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100", className)}>
      The SMART CRICKET API is not reachable right now, so live data could not be loaded. Start it with <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-xs">pnpm dev:api</code> or check <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-xs">NEXT_PUBLIC_API_URL</code>.
    </div>
  );
}

export function ListSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function StatTile({ label, value, hint, icon: Icon, accent, className, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: LucideIcon; accent?: "primary" | "gold" | "live" | "muted"; className?: string; href?: string }) {
  const accents = { primary: "text-primary", gold: "text-gold", live: "text-[oklch(0.8_0.18_27)]", muted: "text-muted-foreground" };
  const body = (
    <div className={cn("group relative overflow-hidden rounded-xl border border-border bg-card p-4 transition-colors", href && "hover:border-primary/40", className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
        {Icon ? <Icon className={cn("size-4", accents[accent ?? "muted"])} /> : null}
      </div>
      <div className="mt-2 text-2xl font-bold tabular tracking-tight">{value}</div>
      {hint ? <div className="mt-1 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function KeyValue({ items, className, columns = 2 }: { items: { label: string; value: React.ReactNode }[]; className?: string; columns?: 1 | 2 | 3 | 4 }) {
  const cols = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-2 sm:grid-cols-4" };
  return (
    <dl className={cn("grid gap-x-6 gap-y-3", cols[columns], className)}>
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{it.label}</dt>
          <dd className="mt-0.5 truncate text-sm font-medium">{it.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Pagination({ page, pageSize, total, onPage, className }: { page: number; pageSize: number; total: number; onPage: (page: number) => void; className?: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className={cn("flex items-center justify-between gap-3 text-sm text-muted-foreground", className)}>
      <span>
        Page {page} of {pages} · {total} total
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

/** Consistent banner for information that must not be mistaken for something it is not (test payments, provisional DLS, demo data…). */
export function Notice({ tone = "info", title, children, className }: { tone?: "info" | "warning" | "success" | "danger"; title?: string; children: React.ReactNode; className?: string }) {
  const tones = {
    info: "border-sky-400/30 bg-sky-500/10 text-sky-100",
    warning: "border-amber-400/30 bg-amber-500/10 text-amber-100",
    success: "border-emerald-400/30 bg-emerald-500/10 text-emerald-100",
    danger: "border-red-400/30 bg-red-500/10 text-red-100",
  };
  return (
    <div className={cn("rounded-lg border px-4 py-3 text-sm", tones[tone], className)}>
      {title ? <div className="mb-0.5 font-semibold">{title}</div> : null}
      <div className="text-[13px] leading-relaxed opacity-90">{children}</div>
    </div>
  );
}

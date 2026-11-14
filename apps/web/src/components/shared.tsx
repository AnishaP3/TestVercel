"use client";

import type { VerificationLevel } from "@smart-cricket/types";
import { VERIFICATION_LABELS } from "@smart-cricket/types";
import { AlertTriangle, BadgeCheck, ChevronLeft, ChevronRight, FlaskConical, Inbox, RefreshCw, ShieldAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/misc";

/** Brand mark: a stylised ball seam over a pitch block. */
export function Logo({ className, withText = true, size = 28 }: { className?: string; withText?: boolean; size?: number }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-semibold tracking-tight", className)}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
        <defs>
          <linearGradient id="sc-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="oklch(0.85 0.2 145)" />
            <stop offset="1" stopColor="oklch(0.6 0.17 150)" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#sc-g)" />
        <circle cx="16" cy="16" r="7.5" fill="oklch(0.16 0.03 262)" />
        <path d="M11.5 11.5c3 2.5 3 6.5 0 9M20.5 11.5c-3 2.5-3 6.5 0 9" stroke="oklch(0.85 0.2 145)" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      </svg>
      {withText ? (
        <span className="font-display text-[15px] leading-none">
          SMART <span className="text-gradient">CRICKET</span>
        </span>
      ) : null}
    </span>
  );
}

/** Shown on every record seeded for demonstration. Never confuse demo rows with real activity. */
export function DemoBadge({ isDemo, className }: { isDemo?: boolean | null; className?: string }) {
  if (!isDemo) return null;
  return (
    <Badge variant="demo" className={className} title="Demonstration data seeded for evaluation — not a real match, team or person">
      <FlaskConical /> Demo
    </Badge>
  );
}

export function VerificationBadge({ level, className }: { level?: VerificationLevel | string | null; className?: string }) {
  if (!level) return null;
  const verified = level !== "self_reported";
  return (
    <Badge variant={verified ? "default" : "muted"} className={className} title={verified ? "Recorded through the ball-by-ball scoring system and confirmed" : "Entered by the user; not yet confirmed by a scorer or organiser"}>
      {verified ? <BadgeCheck /> : <ShieldAlert />}
      {VERIFICATION_LABELS[level as VerificationLevel] ?? level}
    </Badge>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2.5", className)}>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-live opacity-60" />
      <span className="relative inline-flex size-2.5 rounded-full bg-live" />
    </span>
  );
}

export function PageHeader({ title, description, actions, eyebrow, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back ? (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-3.5" /> {back.label}
          </Link>
        ) : null}
        {eyebrow ? <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</div> : null}
        <h1 className="truncate text-2xl font-semibold sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }: { icon?: typeof Inbox; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 px-6 py-12 text-center", className)}>
      <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = "Couldn't load this" }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/5 px-6 py-10 text-center">
      <AlertTriangle className="mb-2 size-5 text-[oklch(0.8_0.15_25)]" />
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{errorMessage(error)}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw /> Retry
        </Button>
      ) : null}
    </div>
  );
}

export function ListSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-2xl" />
      ))}
    </div>
  );
}

export function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
      <span>
        Page {page} of {totalPages}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft /> Prev
        </Button>
        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          Next <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

export function Stat({ label, value, hint, className, accent }: { label: ReactNode; value: ReactNode; hint?: ReactNode; className?: string; accent?: "primary" | "gold" | "live" }) {
  return (
    <div className={cn("rounded-xl border border-border/70 bg-card/70 p-4", className)}>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("mt-1 font-display text-2xl font-semibold tabular", accent === "primary" && "text-primary", accent === "gold" && "text-gold", accent === "live" && "text-live")}>{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, "live" | "default" | "muted" | "gold" | "destructive" | "warning" | "secondary" | "success"> = {
    live: "live",
    innings_break: "live",
    interrupted: "destructive",
    toss: "live",
    scheduled: "warning",
    draft: "muted",
    completed: "default",
    abandoned: "muted",
    no_result: "muted",
    cancelled: "muted",
    in_progress: "live",
    registration_open: "default",
    registration_closed: "secondary",
    approved: "default",
    pending: "warning",
    requested: "warning",
    rejected: "destructive",
    accepted: "default",
    declined: "destructive",
    succeeded: "default",
    refunded: "muted",
    failed: "destructive",
  };
  return (
    <Badge variant={map[status] ?? "secondary"}>
      {status === "live" ? <LiveDot className="mr-0.5 size-2" /> : null}
      {status.replace(/_/g, " ")}
    </Badge>
  );
}

export function TestModeBanner({ children }: { children?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm">
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-gold" />
      <div>{children ?? "Payments run in test mode. No real money moves until a provider is configured and verified by the platform team."}</div>
    </div>
  );
}

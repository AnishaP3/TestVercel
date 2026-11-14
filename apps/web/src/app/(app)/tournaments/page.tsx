"use client";

import { MATCH_FORMAT_LABELS, TournamentStatus, type MatchFormat } from "@smart-cricket/types";
import { CalendarRange, MapPin, Plus, Trophy, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination, StatusPill } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { formatDate, humanize } from "@/lib/utils";

export interface TournamentListItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  country: string | null;
  city: string | null;
  format: MatchFormat;
  oversPerInnings: number | null;
  type: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  maxTeams: number | null;
  competitionLevel: string | null;
  registrationOpen: boolean;
  isDemo: boolean;
  organizerName?: string;
  approvedTeams?: number;
  matchCount?: number;
  completedMatches?: number;
}

function TournamentsInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const { user } = useAuth();
  const q = sp.get("q") ?? "";
  const status = sp.get("status") ?? "";
  const mine = sp.get("mine") === "1";
  const page = Number(sp.get("page") ?? 1);
  const dq = useDebounced(q, 350);

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    router.replace(`/tournaments?${next.toString()}`);
  };

  const { data, meta, error, loading, refetch } = useApi<TournamentListItem[]>("/tournaments", { query: { q: dq || undefined, status: status || undefined, mine: mine && user ? true : undefined, page, pageSize: 12 }, deps: [user?.id] });

  return (
    <>
      <PageHeader
        title="Tournaments"
        description="Leagues, knockouts and group competitions with live standings, net run rate and awards."
        actions={
          user ? (
            <Button asChild>
              <Link href="/tournaments/new">
                <Plus /> New tournament
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="mb-5 grid gap-2 sm:grid-cols-3">
        <Input placeholder="Search by name or city" value={q} onChange={(e) => set({ q: e.target.value || null })} />
        <NativeSelect value={status} onChange={(e) => set({ status: e.target.value || null })}>
          <option value="">Any status</option>
          {TournamentStatus.options.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </NativeSelect>
        {user ? (
          <label className="flex h-10 items-center gap-2 rounded-lg border border-input px-3 text-sm">
            <input type="checkbox" checked={mine} onChange={(e) => set({ mine: e.target.checked ? "1" : null })} className="accent-[var(--primary)]" />
            Organising or playing in
          </label>
        ) : null}
      </div>

      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Trophy} title="No tournaments found" description={user ? "Create one and invite teams to register." : "Sign in to organise a tournament."} />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.map((t) => (
              <Link key={t.id} href={`/tournaments/${t.id}`}>
                <Card className="h-full p-4 transition-colors hover:border-primary/40">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <StatusPill status={t.status} />
                    <span className="text-xs text-muted-foreground">
                      {humanize(t.type)} · {MATCH_FORMAT_LABELS[t.format] ?? t.format}
                    </span>
                    <DemoBadge isDemo={t.isDemo} />
                  </div>
                  <h3 className="font-semibold leading-tight">{t.name}</h3>
                  {t.description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{t.description}</p> : null}
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarRange className="size-3" /> {formatDate(t.startDate)} – {formatDate(t.endDate)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3" /> {[t.city, t.country].filter(Boolean).join(", ") || "—"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="size-3" /> {t.approvedTeams ?? 0}
                      {t.maxTeams ? `/${t.maxTeams}` : ""} teams
                    </span>
                    {t.matchCount != null ? (
                      <span>
                        {t.completedMatches ?? 0}/{t.matchCount} matches played
                      </span>
                    ) : null}
                  </div>
                </Card>
              </Link>
            ))}
          </div>
          {meta?.pagination ? <Pagination page={meta.pagination.page} totalPages={meta.pagination.totalPages} onChange={(p) => set({ page: String(p) })} /> : null}
        </>
      )}
    </>
  );
}

export default function TournamentsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <TournamentsInner />
    </Suspense>
  );
}

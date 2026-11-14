"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MATCH_FORMAT_LABELS, MatchFormat, SkillLevel } from "@smart-cricket/types";
import { MapPin, Plus, Shield, Users } from "lucide-react";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Avatar, Switch } from "@/components/ui/misc";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination } from "@/components/shared/states";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import type { TeamCard } from "@/lib/types";
import { humanize } from "@/lib/utils";

export function TeamTile({ team }: { team: TeamCard }) {
  return (
    <Link href={`/teams/${team.id}`} className="group">
      <Card className="flex h-full flex-col gap-3 p-4 transition-colors group-hover:border-primary/40">
        <div className="flex items-start gap-3">
          <Avatar name={team.shortName ?? team.name} src={team.logoUrl} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 font-semibold leading-tight">
              <span className="truncate">{team.name}</span>
              {team.isDemo ? <DemoBadge /> : null}
              {team.isVerified ? <Badge variant="success">Verified</Badge> : null}
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="size-3" />
              {[team.city, team.state, team.country].filter(Boolean).join(", ") || "Location not set"}
            </p>
          </div>
        </div>
        {team.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{team.description}</p> : null}
        <div className="mt-auto flex flex-wrap items-center gap-1.5 text-xs">
          <Badge variant="secondary">{MATCH_FORMAT_LABELS[team.preferredFormat as MatchFormat] ?? team.preferredFormat.toUpperCase()}</Badge>
          <Badge variant="outline">{humanize(team.skillLevel)}</Badge>
          {team.isRecruiting ? <Badge variant="gold">Recruiting</Badge> : null}
          <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground">
            <Users className="size-3" /> {team.memberCount ?? 0}
            {typeof team.matchesPlayed === "number" ? ` · ${team.wins ?? 0}W / ${team.matchesPlayed}M` : ""}
          </span>
        </div>
      </Card>
    </Link>
  );
}

function TeamsInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const { user } = useAuth();
  const q = sp.get("q") ?? "";
  const dq = useDebounced(q, 300);
  const get = (k: string) => sp.get(k) ?? "";
  const page = Number(sp.get("page") ?? 1);
  const mine = get("mine") === "1";
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    router.replace(`/teams?${next.toString()}`);
  };
  const teams = useApi<TeamCard[]>("/teams", {
    query: { q: dq || undefined, country: get("country") || undefined, format: get("format") || undefined, skillLevel: get("skill") || undefined, recruiting: get("recruiting") === "1" || undefined, mine: mine && user ? true : undefined, page, pageSize: 18 },
    enabled: !mine || Boolean(user),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Teams"
        title={mine ? "My teams" : "Find a team"}
        description="Browse clubs and social sides, see who is recruiting, or set up your own squad with captain, vice-captain and roles."
        actions={
          <Button asChild>
            <Link href="/teams/new">
              <Plus /> Create team
            </Link>
          </Button>
        }
      />
      <div className="grid gap-3 rounded-xl border border-border bg-card/60 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <Input placeholder="Search by name or short name" value={q} onChange={(e) => set({ q: e.target.value || null })} className="lg:col-span-2" />
        <NativeSelect value={get("format")} onChange={(e) => set({ format: e.target.value || null })}>
          <option value="">Any format</option>
          {MatchFormat.options.map((f) => (
            <option key={f} value={f}>
              {MATCH_FORMAT_LABELS[f]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={get("skill")} onChange={(e) => set({ skill: e.target.value || null })}>
          <option value="">Any level</option>
          {SkillLevel.options.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </NativeSelect>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-input px-3 text-sm">
          <span>Recruiting only</span>
          <Switch checked={get("recruiting") === "1"} onCheckedChange={(v) => set({ recruiting: v ? "1" : null })} />
        </div>
      </div>
      {user ? (
        <div className="flex gap-2">
          <Button size="sm" variant={mine ? "outline" : "secondary"} onClick={() => set({ mine: null })}>
            All teams
          </Button>
          <Button size="sm" variant={mine ? "secondary" : "outline"} onClick={() => set({ mine: "1" })}>
            <Shield /> My teams
          </Button>
        </div>
      ) : null}

      {teams.error ? <ErrorState message={teams.error} retry={teams.refetch} /> : null}
      {teams.loading && !teams.data ? <ListSkeleton rows={6} /> : null}
      {teams.data ? (
        teams.data.length ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {teams.data.map((t) => (
                <TeamTile key={t.id} team={t} />
              ))}
            </div>
            <Pagination page={page} pageSize={18} total={teams.meta?.pagination?.total ?? teams.data.length} onPage={(p) => set({ page: String(p) })} />
          </>
        ) : (
          <EmptyState icon={Users} title={mine ? "You are not in a team yet" : "No teams match these filters"} description={mine ? "Create a team or ask a captain for an invitation." : "Try widening your search, or be the first to set up a team in your area."} action={<Button asChild size="sm"><Link href="/teams/new">Create a team</Link></Button>} />
        )
      ) : null}
    </div>
  );
}

export default function TeamsPage() {
  return (
    <React.Suspense fallback={<ListSkeleton rows={6} />}>
      <TeamsInner />
    </React.Suspense>
  );
}

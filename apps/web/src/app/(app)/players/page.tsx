"use client";

import { AgeCategory, Availability, MATCH_FORMAT_LABELS, MatchFormat, PlayingRole, SkillLevel } from "@smart-cricket/types";
import { MapPin, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { useApi, useDebounced } from "@/lib/hooks";
import { humanize, pgArray } from "@/lib/utils";

export interface PlayerListItem {
  userId: string;
  displayName: string;
  fullName: string;
  avatarUrl: string | null;
  photoUrl: string | null;
  bio: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  ageCategory: string;
  preferredFormats: string[] | string;
  availability: string;
  skillLevel: string;
  battingStyle: string;
  bowlingStyle: string;
  primaryRole: string;
  secondaryRole: string | null;
  canKeepWicket: boolean;
  isOpenToRecruitment: boolean;
  isVerified: boolean;
  careerRating: number;
  isDemo: boolean;
  matches: number;
  runs: number;
  wickets: number;
  performancePoints: number;
}

function PlayersInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const q = sp.get("q") ?? "";
  const dq = useDebounced(q, 350);
  const get = (k: string) => sp.get(k) ?? "";
  const page = Number(sp.get("page") ?? 1);
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    router.replace(`/players?${next.toString()}`);
  };
  const { data, meta, error, loading, refetch } = useApi<PlayerListItem[]>("/players", {
    query: { q: dq || undefined, country: get("country") || undefined, city: get("city") || undefined, role: get("role") || undefined, format: get("format") || undefined, skillLevel: get("skill") || undefined, ageCategory: get("age") || undefined, availability: get("availability") || undefined, openToRecruitment: get("recruit") === "1" || undefined, sort: get("sort") || undefined, page, pageSize: 24 },
  });

  return (
    <>
      <PageHeader title="Players" description="Searchable player directory. Career figures come from scored matches; self-reported history is labelled as such on each profile." />
      <div className="mb-5 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Input placeholder="Search by name" value={q} onChange={(e) => set({ q: e.target.value || null })} className="lg:col-span-2" />
        <Input placeholder="City" value={get("city")} onChange={(e) => set({ city: e.target.value || null })} />
        <NativeSelect value={get("role")} onChange={(e) => set({ role: e.target.value || null })}>
          <option value="">Any role</option>
          {PlayingRole.options.map((r) => (
            <option key={r} value={r}>
              {humanize(r)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={get("format")} onChange={(e) => set({ format: e.target.value || null })}>
          <option value="">Any format</option>
          {MatchFormat.options.map((f) => (
            <option key={f} value={f}>
              {MATCH_FORMAT_LABELS[f]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={get("skill")} onChange={(e) => set({ skill: e.target.value || null })}>
          <option value="">Any skill level</option>
          {SkillLevel.options.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={get("age")} onChange={(e) => set({ age: e.target.value || null })}>
          <option value="">Any age group</option>
          {AgeCategory.options.map((a) => (
            <option key={a} value={a}>
              {humanize(a)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={get("availability")} onChange={(e) => set({ availability: e.target.value || null })}>
          <option value="">Any availability</option>
          {Availability.options.map((a) => (
            <option key={a} value={a}>
              {humanize(a)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={get("sort")} onChange={(e) => set({ sort: e.target.value || null })}>
          <option value="">Sort: relevance</option>
          <option value="runs">Most runs</option>
          <option value="wickets">Most wickets</option>
          <option value="points">Performance points</option>
          <option value="rating">Career rating</option>
          <option value="recent">Recently joined</option>
        </NativeSelect>
        <label className="flex h-10 items-center gap-2 rounded-lg border border-input px-3 text-sm">
          <input type="checkbox" checked={get("recruit") === "1"} onChange={(e) => set({ recruit: e.target.checked ? "1" : null })} className="accent-[var(--primary)]" /> Open to recruitment
        </label>
      </div>

      {loading && !data ? (
        <ListSkeleton rows={6} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={UsersRound} title="No players match" description="Loosen the filters or search a different city." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.map((p) => (
              <Link key={p.userId} href={`/players/${p.userId}`}>
                <Card className="h-full p-4 transition-colors hover:border-primary/40">
                  <div className="flex items-start gap-3">
                    <Avatar name={p.displayName || p.fullName} src={p.photoUrl ?? p.avatarUrl} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate font-semibold">{p.displayName || p.fullName}</h3>
                        <DemoBadge isDemo={p.isDemo} />
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {humanize(p.primaryRole)}
                        {p.canKeepWicket && !p.primaryRole.includes("wicketkeeper") ? " · WK" : ""} · {humanize(p.skillLevel)}
                      </div>
                      <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="size-3" /> {[p.city, p.country].filter(Boolean).join(", ") || "—"}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-1 text-center">
                    {[
                      ["M", p.matches],
                      ["Runs", p.runs],
                      ["Wkts", p.wickets],
                      ["Pts", Math.round(Number(p.performancePoints))],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-md bg-muted/40 py-1.5">
                        <div className="font-mono text-sm font-semibold tabular">{v}</div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{k}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {pgArray(p.preferredFormats)
                      .slice(0, 3)
                      .map((f) => (
                        <Badge key={f} variant="muted">
                          {MATCH_FORMAT_LABELS[f as keyof typeof MATCH_FORMAT_LABELS] ?? f}
                        </Badge>
                      ))}
                    {p.isOpenToRecruitment ? <Badge variant="success">Open to recruitment</Badge> : null}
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

export default function PlayersPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <PlayersInner />
    </Suspense>
  );
}

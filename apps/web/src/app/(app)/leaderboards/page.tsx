"use client";

import { AgeCategory, MATCH_FORMAT_LABELS, MatchFormat } from "@smart-cricket/types";
import { BadgeCheck, BarChart3 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, VerificationBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useApi, useDebounced } from "@/lib/hooks";
import { humanize } from "@/lib/utils";

const METRICS: [string, string, string][] = [
  ["runs", "Most runs", "Runs"],
  ["wickets", "Most wickets", "Wkts"],
  ["batting_average", "Batting average", "Avg"],
  ["strike_rate", "Strike rate (min 30 balls)", "SR"],
  ["economy", "Economy (min 4 overs)", "Econ"],
  ["fielding_points", "Fielding points", "Pts"],
  ["performance_points", "Performance points", "Pts"],
  ["sixes", "Most sixes", "6s"],
  ["catches", "Most catches", "Ct"],
];

interface Row {
  rank: number;
  playerId: string;
  fullName: string;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  primaryRole: string | null;
  ageCategory: string | null;
  matches: number;
  value: number | string;
  allVerified: boolean;
  isDemo?: boolean;
}

interface Leaderboard {
  metric: string;
  format: string;
  scope: string;
  verifiedOnly: boolean;
  minMatches: number;
  rows: Row[];
}

function LeaderboardsInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const metric = sp.get("metric") ?? "runs";
  const format = sp.get("format") ?? "all";
  const scope = sp.get("scope") ?? "global";
  const country = sp.get("country") ?? "";
  const state = sp.get("state") ?? "";
  const city = sp.get("city") ?? "";
  const ageCategory = sp.get("age") ?? "";
  const verifiedOnly = sp.get("verified") === "1";
  const minMatches = sp.get("min") ?? "1";
  const dCountry = useDebounced(country, 350);
  const dState = useDebounced(state, 350);
  const dCity = useDebounced(city, 350);

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`/leaderboards?${next.toString()}`);
  };

  const { data, error, loading, refetch } = useApi<Leaderboard>("/leaderboards", {
    query: { metric, format, scope, country: dCountry || undefined, state: dState || undefined, city: dCity || undefined, ageCategory: ageCategory || undefined, verifiedOnly: verifiedOnly || undefined, minMatches, limit: 50 },
  });
  const label = METRICS.find((m) => m[0] === metric)?.[2] ?? "Value";

  return (
    <>
      <PageHeader title="Leaderboards" description="Computed from per-match performances recorded through live scoring — never from user-typed totals. Filter by format, region, age group and verification." />
      <div className="mb-4 flex flex-wrap gap-2">
        {METRICS.map(([key, name]) => (
          <Button key={key} size="sm" variant={metric === key ? "default" : "outline"} onClick={() => set({ metric: key })}>
            {name}
          </Button>
        ))}
      </div>
      <div className="mb-5 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <NativeSelect value={format} onChange={(e) => set({ format: e.target.value })} aria-label="Format">
          <option value="all">All formats</option>
          {MatchFormat.options.map((f) => (
            <option key={f} value={f}>
              {MATCH_FORMAT_LABELS[f]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={scope} onChange={(e) => set({ scope: e.target.value })} aria-label="Scope">
          <option value="global">Global</option>
          <option value="country">Country</option>
          <option value="state">State / province</option>
          <option value="city">City</option>
        </NativeSelect>
        {scope !== "global" ? <Input placeholder="Country" value={country} onChange={(e) => set({ country: e.target.value || null })} /> : null}
        {scope === "state" ? <Input placeholder="State" value={state} onChange={(e) => set({ state: e.target.value || null })} /> : null}
        {scope === "city" ? <Input placeholder="City" value={city} onChange={(e) => set({ city: e.target.value || null })} /> : null}
        <NativeSelect value={ageCategory} onChange={(e) => set({ age: e.target.value || null })} aria-label="Age category">
          <option value="">All ages</option>
          {AgeCategory.options.map((a) => (
            <option key={a} value={a}>
              {humanize(a)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={minMatches} onChange={(e) => set({ min: e.target.value })} aria-label="Minimum matches">
          {[1, 3, 5, 10, 20].map((n) => (
            <option key={n} value={n}>
              Min {n} {n === 1 ? "match" : "matches"}
            </option>
          ))}
        </NativeSelect>
        <label className="flex h-10 items-center gap-2 rounded-lg border border-input px-3 text-sm">
          <input type="checkbox" checked={verifiedOnly} onChange={(e) => set({ verified: e.target.checked ? "1" : null })} className="accent-[var(--primary)]" />
          <BadgeCheck className="size-4 text-primary" /> Verified only
        </label>
      </div>

      {loading && !data ? (
        <ListSkeleton rows={6} />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data.rows.length ? (
        <EmptyState icon={BarChart3} title="No qualifying performances" description="Try a wider scope, a lower minimum, or include self-reported performances." />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Player</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="text-right">Matches</TableHead>
                <TableHead className="text-right">{label}</TableHead>
                <TableHead>Verification</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((r) => (
                <TableRow key={r.playerId}>
                  <TableCell className={`font-mono ${r.rank <= 3 ? "font-bold text-gold" : "text-muted-foreground"}`}>{r.rank}</TableCell>
                  <TableCell>
                    <Link href={`/players/${r.playerId}`} className="flex items-center gap-2 hover:text-primary">
                      <Avatar name={r.fullName} src={r.avatarUrl} size="sm" />
                      <span className="font-medium">{r.fullName}</span>
                      <DemoBadge isDemo={r.isDemo} />
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{humanize(r.primaryRole)}</TableCell>
                  <TableCell className="text-muted-foreground">{[r.city, r.country].filter(Boolean).join(", ") || "—"}</TableCell>
                  <TableCell className="text-right font-mono tabular">{r.matches}</TableCell>
                  <TableCell className="text-right font-mono text-base font-semibold tabular">{r.value}</TableCell>
                  <TableCell>
                    <VerificationBadge level={r.allVerified ? "scorer_verified" : "self_reported"} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="border-t border-border/60 px-4 py-2 text-xs text-muted-foreground">
            {data.verifiedOnly ? "Only scorer/organiser-verified performances are counted." : "\"Scorer verified\" means every counted performance came from verified matches; mixed records show as self-reported."}
          </div>
        </Card>
      )}
    </>
  );
}

export default function LeaderboardsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <LeaderboardsInner />
    </Suspense>
  );
}

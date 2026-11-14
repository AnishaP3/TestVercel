"use client";

import { MATCH_FORMAT_LABELS, MatchFormat, MatchStatus } from "@smart-cricket/types";
import { Plus, Radio } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MatchCard, type MatchListItem } from "@/components/matches/match-card";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";

function MatchesInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const { user } = useAuth();
  const status = sp.get("status") ?? "";
  const format = sp.get("format") ?? "";
  const city = sp.get("city") ?? "";
  const mine = sp.get("mine") === "1";
  const page = Number(sp.get("page") ?? 1);
  const debouncedCity = useDebounced(city, 350);

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    if (!("page" in patch)) next.delete("page");
    router.replace(`/matches?${next.toString()}`);
  };

  const query = { status: status || undefined, format: format || undefined, city: debouncedCity || undefined, mine: mine && user ? true : undefined, page, pageSize: 12 };
  const { data, meta, error, loading, refetch: reload } = useApi<MatchListItem[]>("/matches", { query, deps: [user?.id] });
  const pagination = meta?.pagination;

  return (
    <>
      <PageHeader
        title="Matches"
        description="Live, upcoming and completed matches. Public matches are visible to everyone; private ones only to participants."
        actions={
          <>
            <Button variant={status === "live" ? "default" : "outline"} size="sm" onClick={() => set({ status: status === "live" ? null : "live" })}>
              <Radio className={status === "live" ? "" : "text-live"} /> Live now
            </Button>
            {user ? (
              <Button size="sm" asChild>
                <Link href="/matches/new">
                  <Plus /> New match
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <div className="mb-5 grid gap-2 sm:grid-cols-4">
        <NativeSelect value={status} onChange={(e) => set({ status: e.target.value || null })} aria-label="Status">
          <option value="">Any status</option>
          {MatchStatus.options.map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, " ")}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={format} onChange={(e) => set({ format: e.target.value || null })} aria-label="Format">
          <option value="">Any format</option>
          {MatchFormat.options.map((f) => (
            <option key={f} value={f}>
              {MATCH_FORMAT_LABELS[f]}
            </option>
          ))}
        </NativeSelect>
        <Input placeholder="City" value={city} onChange={(e) => set({ city: e.target.value || null })} aria-label="City" />
        {user ? (
          <label className="flex h-10 items-center gap-2 rounded-lg border border-input px-3 text-sm">
            <input type="checkbox" checked={mine} onChange={(e) => set({ mine: e.target.checked ? "1" : null })} className="accent-[var(--primary)]" />
            Only my matches
          </label>
        ) : null}
      </div>

      {loading && !data ? (
        <ListSkeleton rows={6} />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data?.length ? (
        <EmptyState
          title="No matches match these filters"
          description={user ? "Create a match between two teams to start scoring." : "Sign in to create a match, or clear the filters."}
          action={
            user ? (
              <Button asChild>
                <Link href="/matches/new">Create a match</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
          {pagination ? <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={(p) => set({ page: String(p) })} /> : null}
        </>
      )}
    </>
  );
}

export default function MatchesPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <MatchesInner />
    </Suspense>
  );
}

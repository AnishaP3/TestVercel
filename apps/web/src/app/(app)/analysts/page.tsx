"use client";

import { AnalysisCategory } from "@smart-cricket/types";
import { Clock, Languages, MapPin, Microscope, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { formatMoney, humanize, pgArray } from "@/lib/utils";

export interface Analyst {
  userId: string;
  headline: string;
  bio: string;
  specializations: string[] | string;
  experienceYears: number;
  qualifications: string[];
  languages: string[];
  basePriceMinor: number;
  currency: string;
  turnaroundHours: number;
  acceptingRequests: boolean;
  sampleReportUrl: string | null;
  ratingAvg: number | string | null;
  ratingCount: number;
  completedRequests: number;
  isVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
  city: string | null;
  country: string | null;
  isDemo: boolean;
}

export default function AnalystsPage() {
  const { user, hasRole } = useAuth();
  const [q, setQ] = useState("");
  const [spec, setSpec] = useState("");
  const [sort, setSort] = useState("rating");
  const dq = useDebounced(q, 350);
  const { data, error, loading, refetch } = useApi<Analyst[]>("/analysts", { query: { q: dq || undefined, specialization: spec || undefined, sort, pageSize: 24 } });
  return (
    <>
      <PageHeader
        eyebrow="Smart Analysis"
        title="Video analysts"
        description="Human analysts review your match or nets footage and return a written report with timestamped comments. Reports are written by people — any AI-assisted drafting is disclosed on the report, never presented as automated coaching."
        actions={
          user ? (
            <div className="flex gap-2">
              <Button asChild variant="outline">
                <Link href="/analysis/requests">My requests</Link>
              </Button>
              {hasRole("analyst") ? (
                <Button asChild>
                  <Link href="/analysts/me">My analyst profile</Link>
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />
      <div className="mb-5 grid gap-2 sm:grid-cols-3">
        <Input placeholder="Search analysts" value={q} onChange={(e) => setQ(e.target.value)} />
        <NativeSelect value={spec} onChange={(e) => setSpec(e.target.value)}>
          <option value="">Any specialisation</option>
          {AnalysisCategory.options.map((c) => (
            <option key={c} value={c}>
              {humanize(c)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="rating">Top rated</option>
          <option value="price">Lowest price</option>
          <option value="turnaround">Fastest turnaround</option>
          <option value="recent">Recently joined</option>
        </NativeSelect>
      </div>
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Microscope} title="No analysts listed yet" description="Analysts create a profile from Settings → Analyst profile." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.map((a) => (
            <Link key={a.userId} href={`/analysts/${a.userId}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-start gap-3">
                  <Avatar name={a.fullName} src={a.avatarUrl} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate font-semibold">{a.fullName}</h3>
                      <DemoBadge isDemo={a.isDemo} />
                      {a.isVerified ? <Badge variant="success">Verified</Badge> : null}
                    </div>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{a.headline}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {pgArray(a.specializations).map((s) => (
                    <Badge key={s} variant="muted">
                      {humanize(s)}
                    </Badge>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-mono text-sm font-semibold text-primary">from {formatMoney(a.basePriceMinor, a.currency)}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3" /> {a.turnaroundHours}h
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Languages className="size-3" /> {a.languages.join(", ").toUpperCase()}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3" /> {[a.city, a.country].filter(Boolean).join(", ") || "—"}
                  </span>
                  <span className="ml-auto inline-flex items-center gap-1">
                    <Star className={`size-3.5 ${a.ratingCount ? "fill-gold text-gold" : ""}`} /> {a.ratingCount ? `${Number(a.ratingAvg).toFixed(1)} (${a.ratingCount})` : "New"} · {a.completedRequests} done
                  </span>
                </div>
                {!a.acceptingRequests ? <div className="mt-2 text-xs text-warning">Not accepting new requests</div> : null}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

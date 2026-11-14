"use client";

import { Microscope } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatMoney, humanize, relativeTime } from "@/lib/utils";

export interface AnalysisRequestRow {
  id: string;
  requesterId: string;
  analystUserId: string;
  category: string;
  title: string;
  status: string;
  priceMinor: number;
  currency: string;
  requesterName: string;
  analystName: string;
  commentCount: number;
  hasReport: boolean;
  createdAt: string;
  updatedAt: string;
}

export default function AnalysisRequestsPage() {
  const { user, loading: authLoading } = useAuth();
  const [role, setRole] = useState<"all" | "requester" | "analyst">("all");
  const { data, error, loading, refetch } = useApi<AnalysisRequestRow[]>(user ? "/analysis/requests" : null, { query: { role }, deps: [user?.id, role] });
  if (!authLoading && !user)
    return (
      <EmptyState
        icon={Microscope}
        title="Sign in to see your analysis requests"
        action={
          <Button asChild>
            <Link href="/auth/login?next=/analysis/requests">Sign in</Link>
          </Button>
        }
      />
    );
  return (
    <>
      <PageHeader
        back={{ href: "/analysts", label: "Analysts" }}
        title="Analysis requests"
        description="Requests you've submitted and — if you're an analyst — requests assigned to you. Every step is tracked: submitted → accepted → in review → report delivered → completed."
        actions={
          <NativeSelect value={role} onChange={(e) => setRole(e.target.value as typeof role)} className="w-44">
            <option value="all">All</option>
            <option value="requester">I requested</option>
            <option value="analyst">Assigned to me</option>
          </NativeSelect>
        }
      />
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState
          icon={Microscope}
          title="No requests yet"
          description="Pick an analyst and send footage to get started."
          action={
            <Button asChild>
              <Link href="/analysts">Browse analysts</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((r) => (
            <Link key={r.id} href={`/analysis/requests/${r.id}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{r.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {humanize(r.category)} · {r.requesterId === user?.id ? `Analyst: ${r.analystName}` : `From: ${r.requesterName}`}
                    </div>
                  </div>
                  <StatusPill status={r.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-mono">{formatMoney(r.priceMinor, r.currency)}</span>
                  <span>· {r.commentCount} video notes</span>
                  {r.hasReport ? <Badge variant="success">Report delivered</Badge> : null}
                  <span className="ml-auto">updated {relativeTime(r.updatedAt)}</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

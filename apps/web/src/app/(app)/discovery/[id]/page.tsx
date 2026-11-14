"use client";

import { MATCH_FORMAT_LABELS } from "@smart-cricket/types";
import { CalendarDays, Clock, MapPin, MessageSquare, Users } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, humanize, pgArray } from "@/lib/utils";

interface Response {
  id: string;
  responderId: string;
  message: string | null;
  status: string;
  teamId: string | null;
  createdAt: string;
  fullName?: string;
  avatarUrl?: string | null;
  primaryRole?: string | null;
  skillLevel?: string | null;
  careerRating?: number | string | null;
}

interface PostDetail {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  type: string;
  title: string;
  description: string | null;
  country: string;
  state: string | null;
  city: string;
  date: string | null;
  startTime: string | null;
  format: string | null;
  skillLevel: string | null;
  teamName: string | null;
  venueName: string | null;
  positionsNeeded: string[] | string;
  playersNeeded: number | null;
  discipline: string | null;
  status: string;
  expiresAt: string | null;
  createdAt: string;
  responseCount: number;
  responses: Response[];
}

export default function DiscoveryPostPage() {
  const { id } = useParams<{ id: string }>();
  const { user, isAdmin } = useAuth();
  const { data: p, error, loading, refetch } = useApi<PostDetail>(`/discovery/posts/${id}`, { deps: [user?.id] });
  const [busy, setBusy] = useState<string | null>(null);
  if (loading && !p) return <ListSkeleton rows={4} />;
  if (error || !p) return <ErrorState error={error} onRetry={refetch} />;
  const mine = user?.id === p.authorId || isAdmin;

  const decide = async (responderId: string, status: "accepted" | "declined") => {
    setBusy(responderId);
    try {
      await api.post(`/discovery/posts/${p.id}/responses/${responderId}/decision`, { status });
      toast.success(status === "accepted" ? "Accepted — they've been notified" : "Declined");
      refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const setStatus = async (status: "open" | "filled" | "closed") => {
    setBusy("status");
    try {
      await api.patch(`/discovery/posts/${p.id}`, { status });
      toast.success(`Post marked ${status}`);
      refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        back={{ href: "/discovery", label: "Smart Play" }}
        eyebrow={humanize(p.type)}
        title={
          <span className="flex items-center gap-2">
            {p.title} <DemoBadge isDemo={/\(Demo\)/.test(p.title)} />
            <Badge variant={p.status === "open" ? "success" : "muted"}>{humanize(p.status)}</Badge>
          </span>
        }
        description={`Posted by ${p.authorName}${p.teamName ? ` · ${p.teamName}` : ""} · ${formatDateTime(p.createdAt)}`}
        actions={
          mine ? (
            <div className="flex gap-2">
              {p.status === "open" ? (
                <>
                  <Button variant="outline" size="sm" loading={busy === "status"} onClick={() => setStatus("filled")}>
                    Mark filled
                  </Button>
                  <Button variant="ghost" size="sm" loading={busy === "status"} onClick={() => setStatus("closed")}>
                    Close
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="sm" loading={busy === "status"} onClick={() => setStatus("open")}>
                  Reopen
                </Button>
              )}
            </div>
          ) : null
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardContent className="grid gap-4 p-5">
            {p.description ? <p className="text-sm leading-relaxed">{p.description}</p> : null}
            <div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4" /> {[p.city, p.state, p.country].filter(Boolean).join(", ")}
                {p.venueName ? ` · ${p.venueName}` : ""}
              </span>
              {p.date ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-4" /> {formatDate(p.date)}
                </span>
              ) : null}
              {p.startTime ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-4" /> {p.startTime.slice(0, 5)}
                </span>
              ) : null}
              {p.playersNeeded ? (
                <span className="inline-flex items-center gap-1.5">
                  <Users className="size-4" /> {p.playersNeeded} needed{pgArray(p.positionsNeeded).length ? ` · ${pgArray(p.positionsNeeded).map(humanize).join(", ")}` : ""}
                </span>
              ) : null}
              {p.format ? <span>{MATCH_FORMAT_LABELS[p.format as keyof typeof MATCH_FORMAT_LABELS] ?? p.format}</span> : null}
              {p.skillLevel ? <span>{humanize(p.skillLevel)} level</span> : null}
              {p.discipline ? <span>{humanize(p.discipline)} practice</span> : null}
              {p.expiresAt ? <span>Expires {formatDateTime(p.expiresAt)}</span> : null}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <MessageSquare className="mr-1.5 inline size-4" /> Responses ({mine ? p.responses.length : p.responseCount})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!p.responses.length ? (
              <EmptyState className="py-6" icon={MessageSquare} title={mine ? "No responses yet" : user ? "You haven't responded" : "Sign in to respond"} />
            ) : (
              <ul className="space-y-3">
                {p.responses.map((r) => (
                  <li key={r.id} className="rounded-lg border border-border/70 p-3">
                    <div className="flex items-center gap-2">
                      <Avatar name={r.fullName ?? "You"} src={r.avatarUrl} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{r.fullName ?? "Your response"}</div>
                        {r.primaryRole ? (
                          <div className="text-xs text-muted-foreground">
                            {humanize(r.primaryRole)} · {humanize(r.skillLevel)} · rating {Number(r.careerRating ?? 0).toFixed(0)}
                          </div>
                        ) : null}
                      </div>
                      <Badge variant={r.status === "accepted" ? "success" : r.status === "declined" ? "muted" : "warning"}>{humanize(r.status)}</Badge>
                    </div>
                    {r.message ? <p className="mt-2 text-sm text-muted-foreground">{r.message}</p> : null}
                    {mine && r.status === "pending" ? (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" loading={busy === r.responderId} onClick={() => decide(r.responderId, "accepted")}>
                          Accept
                        </Button>
                        <Button size="sm" variant="outline" loading={busy === r.responderId} onClick={() => decide(r.responderId, "declined")}>
                          Decline
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

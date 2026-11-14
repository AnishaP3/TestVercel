"use client";

import { MATCH_FORMAT_LABELS } from "@smart-cricket/types";
import { CalendarDays, MapPin, Megaphone } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, humanize, pgArray, relativeTime } from "@/lib/utils";

interface Application {
  id: string;
  applicantId: string;
  message: string | null;
  status: string;
  createdAt: string;
  fullName?: string;
  avatarUrl?: string | null;
  primaryRole?: string | null;
  skillLevel?: string | null;
  careerRuns?: number | null;
  careerWickets?: number | null;
}
interface Detail {
  id: string;
  teamId: string;
  teamName: string;
  teamLogo: string | null;
  teamCity: string | null;
  preferredFormat: string | null;
  authorId: string;
  title: string;
  description: string | null;
  rolesNeeded: string[] | string;
  skillLevel: string | null;
  ageCategory: string | null;
  country: string | null;
  city: string | null;
  trialDate: string | null;
  status: string;
  createdAt: string;
  applications: Application[];
  canManage?: boolean;
}

export default function RecruitmentPostPage() {
  const { id } = useParams<{ id: string }>();
  const { user, isAdmin } = useAuth();
  const { data: p, error, loading, refetch } = useApi<Detail>(`/recruitment/${id}`, { deps: [user?.id] });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  if (loading && !p) return <ListSkeleton rows={4} />;
  if (error || !p) return <ErrorState error={error} onRetry={refetch} />;
  const manager = Boolean(p.canManage || user?.id === p.authorId || isAdmin);
  const mine = !manager ? p.applications.find((a) => a.applicantId === user?.id) : undefined;

  const decide = async (applicantId: string, status: "accepted" | "declined") => {
    setBusy(applicantId);
    try {
      await api.post(`/recruitment/${p.id}/applications/${applicantId}/decision`, { status });
      toast.success(status === "accepted" ? "Accepted — they've been invited to the squad" : "Declined");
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
        back={{ href: "/organisations?tab=recruitment", label: "Recruitment" }}
        eyebrow="Recruitment call"
        title={
          <span className="flex items-center gap-2">
            {p.title} {p.status !== "open" ? <Badge variant="muted">{humanize(p.status)}</Badge> : null}
          </span>
        }
        description={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={`/teams/${p.teamId}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
              <Avatar name={p.teamName} src={p.teamLogo} size="sm" /> {p.teamName}
            </Link>
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" /> {[p.city ?? p.teamCity, p.country].filter(Boolean).join(", ") || "—"}
            </span>
            {p.trialDate ? (
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-3.5" /> Trial {formatDate(p.trialDate)}
              </span>
            ) : null}
            {p.preferredFormat ? <span>{MATCH_FORMAT_LABELS[p.preferredFormat as keyof typeof MATCH_FORMAT_LABELS] ?? p.preferredFormat}</span> : null}
          </span>
        }
        actions={
          manager ? (
            <Button
              variant="outline"
              loading={busy === "status"}
              onClick={async () => {
                setBusy("status");
                try {
                  await api.patch(`/recruitment/${p.id}`, { status: p.status === "open" ? "closed" : "open" });
                  refetch();
                } catch (err) {
                  toast.error(errorMessage(err));
                } finally {
                  setBusy(null);
                }
              }}
            >
              {p.status === "open" ? "Close call" : "Reopen"}
            </Button>
          ) : null
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="grid gap-5">
          <Card>
            <CardContent className="grid gap-3 p-5 text-sm">
              <p className="whitespace-pre-wrap leading-relaxed">{p.description ?? "No further details."}</p>
              <div className="flex flex-wrap gap-1.5">
                {pgArray(p.rolesNeeded).map((r) => (
                  <Badge key={r} variant="secondary">
                    {humanize(r)}
                  </Badge>
                ))}
                {p.skillLevel ? <Badge variant="muted">{humanize(p.skillLevel)}</Badge> : null}
                {p.ageCategory ? <Badge variant="muted">{humanize(p.ageCategory)}</Badge> : null}
              </div>
            </CardContent>
          </Card>
          {manager ? (
            <Card>
              <CardHeader>
                <CardTitle>Applications ({p.applications.length})</CardTitle>
              </CardHeader>
              <CardContent>
                {!p.applications.length ? (
                  <p className="text-sm text-muted-foreground">No applications yet.</p>
                ) : (
                  <ul className="divide-y divide-border/60 text-sm">
                    {p.applications.map((a) => (
                      <li key={a.id} className="py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={a.fullName} src={a.avatarUrl} size="sm" />
                          <div className="min-w-0 flex-1">
                            <Link href={`/players/${a.applicantId}`} className="font-medium hover:text-primary">
                              {a.fullName}
                            </Link>
                            <div className="text-xs text-muted-foreground">
                              {humanize(a.primaryRole)} · {humanize(a.skillLevel)} · {a.careerRuns ?? 0} runs · {a.careerWickets ?? 0} wkts · {relativeTime(a.createdAt)}
                            </div>
                          </div>
                          <StatusPill status={a.status} />
                        </div>
                        {a.message ? <p className="mt-1 pl-11 text-muted-foreground">{a.message}</p> : null}
                        {a.status === "pending" ? (
                          <div className="mt-2 flex gap-2 pl-11">
                            <Button size="sm" loading={busy === a.applicantId} onClick={() => decide(a.applicantId, "accepted")}>
                              Accept
                            </Button>
                            <Button size="sm" variant="outline" loading={busy === a.applicantId} onClick={() => decide(a.applicantId, "declined")}>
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
          ) : null}
        </div>
        <div>
          {!user ? (
            <Card className="p-5 text-sm">
              <p className="text-muted-foreground">Sign in to apply.</p>
              <Button asChild className="mt-3 w-full">
                <Link href={`/auth/login?next=/recruitment/${p.id}`}>Sign in</Link>
              </Button>
            </Card>
          ) : manager ? (
            <Card className="p-5 text-sm text-muted-foreground">You manage this call. Accepting an applicant sends them a team invitation.</Card>
          ) : mine ? (
            <Card className="p-5 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Your application</span>
                <StatusPill status={mine.status} />
              </div>
              <p className="mt-1 text-muted-foreground">Sent {formatDate(mine.createdAt)}.</p>
            </Card>
          ) : p.status !== "open" ? (
            <Card className="p-5 text-sm text-muted-foreground">This call is closed.</Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>
                  <Megaphone className="mr-1.5 inline size-4" /> Apply
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <Textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Your role, availability, recent form — your profile and verified stats are attached automatically." />
                <Button
                  loading={busy === "apply"}
                  onClick={async () => {
                    setBusy("apply");
                    try {
                      await api.post(`/recruitment/${p.id}/apply`, { message: message || undefined });
                      toast.success("Application sent");
                      refetch();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  Send application
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

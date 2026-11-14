"use client";

import { AnalysisCategory } from "@smart-cricket/types";
import { Clock, FileVideo, Languages, Star, Upload } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DemoBadge, ErrorState, ListSkeleton, PageHeader, TestModeBanner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { getMediaConfig, uploadFile } from "@/lib/upload";
import { formatDate, formatMoney, humanize, pgArray } from "@/lib/utils";
import type { Analyst } from "../page";

interface AnalystDetail extends Analyst {
  feedback: { rating: number; comment: string | null; category: string; updatedAt: string }[];
}

export default function AnalystPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: a, error, loading, refetch } = useApi<AnalystDetail>(`/analysts/${id}`);
  if (loading && !a) return <ListSkeleton rows={4} />;
  if (error || !a) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <>
      <PageHeader
        back={{ href: "/analysts", label: "Analysts" }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={a.fullName} src={a.avatarUrl} size="xl" />
            <span>
              <span className="flex items-center gap-2">
                {a.fullName} <DemoBadge isDemo={a.isDemo} /> {a.isVerified ? <Badge variant="success">Verified</Badge> : null}
              </span>
              <span className="block text-sm font-normal text-muted-foreground">{a.headline}</span>
            </span>
          </span>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
        <div className="grid gap-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Base price", formatMoney(a.basePriceMinor, a.currency)],
              ["Turnaround", `${a.turnaroundHours}h`],
              ["Experience", `${a.experienceYears} yrs`],
              ["Completed", a.completedRequests],
            ].map(([k, v]) => (
              <Card key={String(k)} className="p-4">
                <div className="font-mono text-xl font-bold">{v}</div>
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{k}</div>
              </Card>
            ))}
          </div>
          <Card>
            <CardContent className="grid gap-4 p-5 text-sm">
              <p className="leading-relaxed">{a.bio}</p>
              <div className="flex flex-wrap gap-1.5">
                {pgArray(a.specializations).map((s) => (
                  <Badge key={s} variant="secondary">
                    {humanize(s)}
                  </Badge>
                ))}
              </div>
              <div className="grid gap-2 text-muted-foreground sm:grid-cols-2">
                <span className="inline-flex items-center gap-1.5">
                  <Languages className="size-4" /> {a.languages.join(", ").toUpperCase()}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-4" /> Typical turnaround {a.turnaroundHours} hours
                </span>
              </div>
              {a.qualifications.length ? (
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Qualifications</div>
                  <ul className="list-disc pl-5">
                    {a.qualifications.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {a.sampleReportUrl ? (
                <a href={a.sampleReportUrl} target="_blank" rel="noreferrer" className="text-primary underline">
                  View sample report
                </a>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <Star className="mr-1.5 inline size-4 text-gold" /> Feedback {a.ratingCount ? `· ${Number(a.ratingAvg).toFixed(1)} / 5` : ""}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!a.feedback.length ? (
                <p className="text-sm text-muted-foreground">No feedback yet. Ratings come only from completed requests.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {a.feedback.map((f, i) => (
                    <li key={i} className="rounded-lg border border-border/70 p-3">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{humanize(f.category)}</span>
                        <span>
                          {"★".repeat(f.rating)} · {formatDate(f.updatedAt)}
                        </span>
                      </div>
                      {f.comment ? <p className="mt-1">{f.comment}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
        {user ? user.id === a.userId ? <Card className="h-fit p-5 text-sm text-muted-foreground">This is your analyst profile. Edit it under Settings → Analyst profile.</Card> : <RequestForm analyst={a} /> : <Card className="h-fit p-5 text-sm"><p className="text-muted-foreground">Sign in to request an analysis.</p><Button asChild className="mt-3 w-full"><Link href={`/auth/login?next=/analysts/${a.userId}`}>Sign in</Link></Button></Card>}
      </div>
    </>
  );
}

function RequestForm({ analyst }: { analyst: AnalystDetail }) {
  const router = useRouter();
  const [storageEnabled, setStorageEnabled] = useState<boolean | null>(null);
  const [f, setF] = useState({ category: pgArray(analyst.specializations)[0] ?? "batting", title: "", description: "", focus: "", link: "" });
  const [videos, setVideos] = useState<{ path: string; name: string }[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getMediaConfig()
      .then((c) => setStorageEnabled(c.enabled))
      .catch(() => setStorageEnabled(false));
  }, []);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Request an analysis</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {!analyst.acceptingRequests ? <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">This analyst is not accepting new requests right now.</p> : null}
        <Field label="Category">
          <NativeSelect value={f.category} onChange={(e) => set("category", e.target.value)}>
            {AnalysisCategory.options.map((c) => (
              <option key={c} value={c}>
                {humanize(c)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Title *" error={errors.title}>
          <Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Front-foot drive technique, Sunday's innings" />
        </Field>
        <Field label="What should the analyst focus on?" error={errors.description}>
          <Textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label="Focus areas (comma-separated)">
          <Input value={f.focus} onChange={(e) => set("focus", e.target.value)} placeholder="head position, bat swing, footwork" />
        </Field>
        <Field label="Footage *" error={errors.videoPaths}>
          {storageEnabled === null ? (
            <p className="text-xs text-muted-foreground">Checking upload availability…</p>
          ) : storageEnabled ? (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-3 text-sm hover:border-primary/50">
              <Upload className="size-4" />
              {progress !== null ? `Uploading… ${progress}%` : "Upload video (mp4 / mov / webm, up to 2 GB)"}
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/webm"
                className="hidden"
                disabled={progress !== null || videos.length >= 5}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setProgress(0);
                  try {
                    const up = await uploadFile("analysis-videos", file, setProgress);
                    setVideos((v) => [...v, { path: up.path, name: file.name }]);
                  } catch (err) {
                    toast.error(errorMessage(err));
                  } finally {
                    setProgress(null);
                    e.target.value = "";
                  }
                }}
              />
            </label>
          ) : (
            <div className="grid gap-2">
              <p className="rounded-lg bg-muted/40 p-2 text-xs text-muted-foreground">Direct uploads need Supabase Storage, which isn&apos;t configured on this server. Paste a link to your footage (Drive, YouTube unlisted, etc.) instead — the analyst gets the link.</p>
              <div className="flex gap-2">
                <Input value={f.link} onChange={(e) => set("link", e.target.value)} placeholder="https://…" />
                <Button
                  variant="outline"
                  disabled={!/^https?:\/\//.test(f.link) || videos.length >= 5}
                  onClick={() => {
                    setVideos((v) => [...v, { path: f.link, name: f.link }]);
                    set("link", "");
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
          )}
          {videos.length ? (
            <ul className="mt-2 space-y-1 text-xs">
              {videos.map((v, i) => (
                <li key={i} className="flex items-center gap-2">
                  <FileVideo className="size-3.5 text-primary" />
                  <span className="truncate">{v.name}</span>
                  <button className="ml-auto text-muted-foreground hover:text-destructive" onClick={() => setVideos(videos.filter((_, j) => j !== i))}>
                    remove
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </Field>
        <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Price</span>
          <span className="font-mono font-semibold">{formatMoney(analyst.basePriceMinor, analyst.currency)}</span>
        </div>
        <TestModeBanner />
        <Button
          loading={busy}
          disabled={!analyst.acceptingRequests || !f.title.trim() || !videos.length}
          onClick={async () => {
            setBusy(true);
            setErrors({});
            try {
              const res = await api.post<{ id: string }>("/analysis/requests", {
                analystUserId: analyst.userId,
                category: f.category,
                title: f.title,
                description: f.description || null,
                videoPaths: videos.map((v) => v.path),
                focusAreas: f.focus
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              });
              toast.success("Request submitted — the analyst has been notified");
              router.push(`/analysis/requests/${res.data.id}`);
            } catch (err) {
              if (err instanceof ApiError) setErrors(err.fieldErrors());
              toast.error(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          Submit request
        </Button>
      </CardContent>
    </Card>
  );
}

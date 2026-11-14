"use client";

import { Bot, FileText, FileVideo, MessageSquare, Send, Star } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { PayButton } from "@/components/payments/pay-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDateTime, formatMoney, humanize, relativeTime } from "@/lib/utils";

interface Detail {
  id: string;
  requesterId: string;
  analystUserId: string;
  category: string;
  title: string;
  description: string;
  focusAreas: string[];
  matchId: string | null;
  status: string;
  priceMinor: number;
  currency: string;
  paymentId: string | null;
  requesterRating: number | null;
  requesterFeedback: string | null;
  createdAt: string;
  updatedAt: string;
  history: { status: string; note: string | null; changedByName: string | null; createdAt: string }[];
  comments: { id: string; videoIndex: number; timestampSeconds: number; comment: string; category: string; authorName: string; createdAt: string }[];
  report: { summary: string; strengths: string[]; improvements: string[]; drills: string[]; reportFilePath: string | null; shareWithSponsors: boolean; aiAssistedDraft: boolean; deliveredAt: string } | null;
  messages: { id: string; senderId: string; senderName: string; body: string; createdAt: string }[];
  people: { requesterName: string; analystName: string } | null;
  videos: { path: string; url: string | null }[];
  storageEnabled: boolean;
  allowedTransitions: string[];
}

const hms = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function AnalysisRequestPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const req = useApi<Detail>(user ? `/analysis/requests/${id}` : null, { deps: [user?.id] });
  const [busy, setBusy] = useState<string | null>(null);
  if (req.loading && !req.data) return <ListSkeleton rows={5} />;
  if (req.error || !req.data) return <ErrorState error={req.error} onRetry={req.refetch} />;
  const r = req.data;
  const isAnalyst = user?.id === r.analystUserId;
  const isRequester = user?.id === r.requesterId;

  const transition = async (status: string) => {
    setBusy(status);
    try {
      await api.post(`/analysis/requests/${r.id}/status`, { status });
      toast.success(`Marked ${humanize(status).toLowerCase()}`);
      req.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const can = (s: string) => r.allowedTransitions.includes(s) && ((isAnalyst && ["accepted", "declined", "in_review"].includes(s)) || (isRequester && ["completed", "cancelled"].includes(s)) || (isAnalyst && s === "cancelled"));

  return (
    <>
      <PageHeader
        back={{ href: "/analysis/requests", label: "Analysis requests" }}
        eyebrow={humanize(r.category)}
        title={
          <span className="flex items-center gap-2">
            {r.title} <StatusPill status={r.status} />
          </span>
        }
        description={`Requested by ${r.people?.requesterName ?? "player"} · analyst ${r.people?.analystName ?? ""} · ${formatMoney(r.priceMinor, r.currency)} · ${formatDateTime(r.createdAt)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {isRequester && r.priceMinor > 0 && !r.paymentId && ["accepted", "in_review", "report_delivered", "completed"].includes(r.status) ? <PayButton category="analyst_service" referenceType="analysis_request" referenceId={r.id} amountMinor={r.priceMinor} currency={r.currency} payeeUserId={r.analystUserId} description={`Analysis — ${r.title}`} /> : null}
            {r.paymentId ? <Badge variant="success">Paid (test)</Badge> : null}
            {can("accepted") ? (
              <Button size="sm" loading={busy === "accepted"} onClick={() => transition("accepted")}>
                Accept
              </Button>
            ) : null}
            {can("declined") ? (
              <Button size="sm" variant="outline" loading={busy === "declined"} onClick={() => transition("declined")}>
                Decline
              </Button>
            ) : null}
            {can("in_review") ? (
              <Button size="sm" loading={busy === "in_review"} onClick={() => transition("in_review")}>
                Start review
              </Button>
            ) : null}
            {can("completed") ? (
              <Button size="sm" loading={busy === "completed"} onClick={() => transition("completed")}>
                Mark completed
              </Button>
            ) : null}
            {can("cancelled") ? (
              <Button size="sm" variant="ghost" loading={busy === "cancelled"} onClick={() => transition("cancelled")}>
                Cancel
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="grid gap-5">
          <Card>
            <CardContent className="grid gap-3 p-5 text-sm">
              <p className="leading-relaxed">{r.description || "No brief provided."}</p>
              {r.focusAreas.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {r.focusAreas.map((f) => (
                    <Badge key={f} variant="muted">
                      {f}
                    </Badge>
                  ))}
                </div>
              ) : null}
              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Footage</div>
                <ul className="space-y-1">
                  {r.videos.map((v, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <FileVideo className="size-4 text-primary" />
                      {v.url || /^https?:\/\//.test(v.path) ? (
                        <a href={v.url ?? v.path} target="_blank" rel="noreferrer" className="truncate text-primary underline">
                          Video {i + 1}
                        </a>
                      ) : (
                        <span className="truncate text-muted-foreground">Video {i + 1} (stored; signed links need storage configured)</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Timestamped notes ({r.comments.length})</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {r.comments.length ? (
                <ul className="divide-y divide-border/60 text-sm">
                  {r.comments.map((c) => (
                    <li key={c.id} className="flex gap-3 py-2">
                      <span className="w-20 shrink-0 font-mono text-xs text-primary">
                        V{c.videoIndex + 1} {hms(c.timestampSeconds)}
                      </span>
                      <span className="flex-1">
                        <Badge variant="muted" className="mr-2">
                          {humanize(c.category)}
                        </Badge>
                        {c.comment}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No notes yet.</p>
              )}
              {isAnalyst && ["accepted", "in_review", "report_delivered"].includes(r.status) ? <CommentForm requestId={r.id} videoCount={r.videos.length} onAdded={req.refetch} /> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <FileText className="mr-1.5 inline size-4" /> Report
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm">
              {r.report ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    Delivered {formatDateTime(r.report.deliveredAt)}
                    {r.report.aiAssistedDraft ? (
                      <Badge variant="warning">
                        <Bot className="mr-1 size-3" /> AI-assisted draft, reviewed by the analyst
                      </Badge>
                    ) : (
                      <Badge variant="muted">Written by the analyst</Badge>
                    )}
                    {r.report.shareWithSponsors ? <Badge variant="muted">Shareable with sponsors</Badge> : null}
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{r.report.summary}</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(
                      [
                        ["Strengths", r.report.strengths],
                        ["Improvements", r.report.improvements],
                        ["Drills", r.report.drills],
                      ] as const
                    ).map(([k, items]) => (
                      <div key={k} className="rounded-lg border border-border/70 p-3">
                        <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{k}</div>
                        {items.length ? (
                          <ul className="list-disc pl-4">
                            {items.map((x, i) => (
                              <li key={i}>{x}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground">{isAnalyst ? "Write the report below when your review is done." : "The analyst hasn't delivered the report yet."}</p>
              )}
              {isAnalyst && ["in_review", "report_delivered"].includes(r.status) ? <ReportForm request={r} onSaved={req.refetch} /> : null}
              {isRequester && ["report_delivered", "completed"].includes(r.status) ? <RateForm request={r} onSaved={req.refetch} /> : null}
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="relative ml-2 border-l border-border/70 pl-4 text-sm">
                {r.history.map((h, i) => (
                  <li key={i} className="mb-3">
                    <span className="absolute -left-[5px] mt-1.5 size-2 rounded-full bg-primary" />
                    <div className="font-medium">{humanize(h.status)}</div>
                    <div className="text-xs text-muted-foreground">
                      {h.changedByName ?? "System"} · {relativeTime(h.createdAt)}
                    </div>
                    {h.note ? <div className="text-xs">{h.note}</div> : null}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
          <Messages request={r} onSent={req.refetch} />
        </div>
      </div>
    </>
  );
}

function CommentForm({ requestId, videoCount, onAdded }: { requestId: string; videoCount: number; onAdded: () => void }) {
  const [f, setF] = useState({ videoIndex: 0, m: "0", s: "0", category: "observation", comment: "" });
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-2 rounded-lg border border-border/70 p-3">
      <div className="grid grid-cols-4 gap-2">
        <NativeSelect value={String(f.videoIndex)} onChange={(e) => setF({ ...f, videoIndex: Number(e.target.value) })}>
          {Array.from({ length: Math.max(1, videoCount) }, (_, i) => (
            <option key={i} value={i}>
              Video {i + 1}
            </option>
          ))}
        </NativeSelect>
        <Input type="number" min={0} value={f.m} onChange={(e) => setF({ ...f, m: e.target.value })} placeholder="min" aria-label="Minutes" />
        <Input type="number" min={0} max={59} value={f.s} onChange={(e) => setF({ ...f, s: e.target.value })} placeholder="sec" aria-label="Seconds" />
        <NativeSelect value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
          {["technique", "tactics", "strength", "improvement", "observation"].map((c) => (
            <option key={c} value={c}>
              {humanize(c)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <Textarea rows={2} placeholder="What do you see at this moment?" value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} />
      <Button
        size="sm"
        className="justify-self-end"
        disabled={!f.comment.trim()}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api.post(`/analysis/requests/${requestId}/comments`, { videoIndex: f.videoIndex, timestampSeconds: Number(f.m) * 60 + Number(f.s), comment: f.comment.trim(), category: f.category });
            setF({ ...f, comment: "" });
            onAdded();
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        Add note
      </Button>
    </div>
  );
}

function ReportForm({ request: r, onSaved }: { request: Detail; onSaved: () => void }) {
  const [f, setF] = useState({ summary: r.report?.summary ?? "", strengths: (r.report?.strengths ?? []).join("\n"), improvements: (r.report?.improvements ?? []).join("\n"), drills: (r.report?.drills ?? []).join("\n"), shareWithSponsors: r.report?.shareWithSponsors ?? false, aiAssistedDraft: r.report?.aiAssistedDraft ?? false });
  const [busy, setBusy] = useState<string | null>(null);
  const lines = (s: string) =>
    s
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean);
  return (
    <div className="grid gap-3 rounded-lg border border-primary/30 p-4">
      <div className="flex items-center justify-between">
        <div className="font-semibold">{r.report ? "Revise report" : "Write report"}</div>
        <Button
          size="sm"
          variant="outline"
          loading={busy === "draft"}
          onClick={async () => {
            setBusy("draft");
            try {
              const res = await api.post<{ draft: { summary: string; strengths: string[]; improvements: string[]; drills: string[] }; aiAssisted: boolean; note: string }>(`/ai/analysis/${r.id}/draft`, {});
              setF({ ...f, summary: res.data.draft.summary, strengths: res.data.draft.strengths.join("\n"), improvements: res.data.draft.improvements.join("\n"), drills: res.data.draft.drills.join("\n"), aiAssistedDraft: res.data.aiAssisted });
              toast.message(res.data.note);
            } catch (err) {
              toast.error(errorMessage(err));
            } finally {
              setBusy(null);
            }
          }}
        >
          <Bot className="size-4" /> Draft notes from facts
        </Button>
      </div>
      <Field label="Summary *">
        <Textarea rows={5} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Strengths (one per line)">
          <Textarea rows={4} value={f.strengths} onChange={(e) => setF({ ...f, strengths: e.target.value })} />
        </Field>
        <Field label="Improvements (one per line)">
          <Textarea rows={4} value={f.improvements} onChange={(e) => setF({ ...f, improvements: e.target.value })} />
        </Field>
        <Field label="Drills (one per line)">
          <Textarea rows={4} value={f.drills} onChange={(e) => setF({ ...f, drills: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-4 text-xs">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={f.aiAssistedDraft} onChange={(e) => setF({ ...f, aiAssistedDraft: e.target.checked })} className="accent-[var(--primary)]" /> AI-assisted draft (disclosed to the player)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={f.shareWithSponsors} onChange={(e) => setF({ ...f, shareWithSponsors: e.target.checked })} className="accent-[var(--primary)]" /> Player may share with sponsors
        </label>
      </div>
      <Button
        className="justify-self-end"
        disabled={f.summary.trim().length < 10}
        loading={busy === "save"}
        onClick={async () => {
          setBusy("save");
          try {
            await api.put(`/analysis/requests/${r.id}/report`, { summary: f.summary.trim(), strengths: lines(f.strengths), improvements: lines(f.improvements), drills: lines(f.drills), shareWithSponsors: f.shareWithSponsors, aiAssistedDraft: f.aiAssistedDraft });
            toast.success("Report delivered");
            onSaved();
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(null);
          }
        }}
      >
        <Send className="size-4" /> {r.report ? "Save revision" : "Deliver report"}
      </Button>
    </div>
  );
}

function RateForm({ request: r, onSaved }: { request: Detail; onSaved: () => void }) {
  const [rating, setRating] = useState(r.requesterRating ?? 0);
  const [comment, setComment] = useState(r.requesterFeedback ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-2 rounded-lg border border-border/70 p-3">
      <div className="text-sm font-semibold">Rate this analysis</div>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} aria-label={`${n} stars`} onClick={() => setRating(n)}>
            <Star className={`size-6 ${n <= rating ? "fill-gold text-gold" : "text-muted-foreground"}`} />
          </button>
        ))}
      </div>
      <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Was it specific, actionable, on time?" />
      <Button
        size="sm"
        className="justify-self-end"
        disabled={!rating}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api.post(`/analysis/requests/${r.id}/rate`, { rating, comment: comment || undefined });
            toast.success("Thanks — rating saved");
            onSaved();
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {r.requesterRating ? "Update rating" : "Submit rating"}
      </Button>
    </div>
  );
}

function Messages({ request: r, onSent }: { request: Detail; onSent: () => void }) {
  const { user } = useAuth();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <MessageSquare className="mr-1.5 inline size-4" /> Messages
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2">
        <div className="max-h-80 space-y-2 overflow-auto scrollbar-thin">
          {r.messages.length ? (
            r.messages.map((m) => (
              <div key={m.id} className={`max-w-[90%] rounded-lg px-3 py-2 text-sm ${m.senderId === user?.id ? "ml-auto bg-primary/15" : "bg-muted/50"}`}>
                <div className="text-[10px] text-muted-foreground">
                  {m.senderName} · {relativeTime(m.createdAt)}
                </div>
                <div className="whitespace-pre-wrap">{m.body}</div>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No messages yet.</p>
          )}
        </div>
        <div className="flex gap-2">
          <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message" onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && body.trim() && document.getElementById("send-msg")?.click()} />
          <Button
            id="send-msg"
            size="icon"
            disabled={!body.trim()}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.post(`/analysis/requests/${r.id}/messages`, { body: body.trim() });
                setBody("");
                onSent();
              } catch (err) {
                toast.error(errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Send className="size-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

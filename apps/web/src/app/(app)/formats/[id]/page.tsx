"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState, ListSkeleton, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, humanize } from "@/lib/utils";
import type { SavedFormat } from "../page";

interface FormatDetail extends SavedFormat {
  rules: { id: string; category: string; title: string; description: string }[];
  explanation: string[];
  ratings: { rating: number; comment: string | null; created_at: string; full_name: string }[];
  modifiers: Record<string, unknown>;
}

export default function FormatDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: f, error, loading, refetch } = useApi<FormatDetail>(`/formats/${id}`, { deps: [user?.id] });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading && !f) return <ListSkeleton rows={4} />;
  if (error || !f) return <ErrorState error={error} onRetry={refetch} />;

  return (
    <>
      <PageHeader
        back={{ href: "/formats", label: "Smart Formats" }}
        eyebrow={f.aiGeneratedCopy ? "Copy written by AI · rules by engine" : "Custom format"}
        title={f.name}
        description={f.tagline ?? undefined}
        actions={
          user ? (
            <div className="flex gap-2">
              <Button asChild variant="outline">
                <Link href={`/tournaments/new?formatId=${f.id}`}>Create tournament</Link>
              </Button>
              <Button asChild>
                <Link href={`/matches/new?formatId=${f.id}`}>Use in a match</Link>
              </Button>
            </div>
          ) : null
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="grid gap-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Players / side", f.playersPerSide],
              ["Overs / innings", f.oversPerInnings],
              ["Balls / over", f.ballsPerOver],
              ["Max overs / bowler", f.maxOversPerBowler ?? "No limit"],
            ].map(([k, v]) => (
              <Card key={String(k)} className="p-4">
                <div className="font-mono text-2xl font-bold tabular">{v}</div>
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{k}</div>
              </Card>
            ))}
          </div>
          <Card>
            <CardContent className="p-5 text-sm leading-relaxed">{f.description}</CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Rules</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-2">
              {f.rules.map((r) => (
                <div key={r.id} className="rounded-lg border border-border/70 p-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="muted">{humanize(r.category)}</Badge>
                    <span className="text-sm font-semibold">{r.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{r.description}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
        <div className="grid content-start gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Community rating</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="flex items-center gap-2">
                <Star className="size-5 fill-gold text-gold" />
                <span className="font-mono text-2xl font-bold">{f.ratingCount ? Number(f.ratingAvg).toFixed(1) : "—"}</span>
                <span className="text-sm text-muted-foreground">
                  {f.ratingCount} {f.ratingCount === 1 ? "rating" : "ratings"} · used in {f.matchesUsing} {f.matchesUsing === 1 ? "match" : "matches"}
                </span>
              </div>
              {user ? (
                <>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} aria-label={`${n} stars`} onClick={() => setRating(n)} className="p-0.5">
                        <Star className={`size-6 ${n <= rating ? "fill-gold text-gold" : "text-muted-foreground"}`} />
                      </button>
                    ))}
                  </div>
                  <Textarea placeholder="What worked, what didn't? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} />
                  <Button
                    size="sm"
                    disabled={!rating}
                    loading={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await api.post(`/formats/${f.id}/rate`, { rating, comment: comment || undefined });
                        toast.success("Thanks for rating");
                        setRating(0);
                        setComment("");
                        refetch();
                      } catch (err) {
                        toast.error(errorMessage(err));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Submit rating
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  <Link href="/auth/login" className="text-primary underline">
                    Sign in
                  </Link>{" "}
                  to rate this format.
                </p>
              )}
              {f.ratings.length ? (
                <ul className="mt-2 space-y-2 border-t border-border/60 pt-3">
                  {f.ratings.map((r, i) => (
                    <li key={i} className="text-sm">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{r.full_name}</span>
                        <span>
                          {"★".repeat(r.rating)} · {formatDate(r.created_at)}
                        </span>
                      </div>
                      {r.comment ? <p className="text-muted-foreground">{r.comment}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-xs text-muted-foreground">
              Created by {f.creatorName} on {formatDate(f.createdAt)}. {f.isPublic ? "Public format." : "Private format."}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

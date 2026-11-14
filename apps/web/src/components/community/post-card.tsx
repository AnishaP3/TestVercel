"use client";

import { Heart, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { relativeTime } from "@/lib/utils";

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  isDemo: boolean;
  body: string;
  mediaUrls: string[];
  groupId: string | null;
  groupName: string | null;
  teamId: string | null;
  teamName: string | null;
  matchId: string | null;
  matchTitle: string | null;
  resultSummary: string | null;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  createdAt: string;
}

export function PostCard({ post: p, onChanged }: { post: Post; onChanged: () => void }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <Link href={`/players/${p.authorId}`}>
            <Avatar name={p.authorName} src={p.authorAvatar} size="md" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
              <Link href={`/players/${p.authorId}`} className="font-semibold hover:text-primary">
                {p.authorName}
              </Link>
              <DemoBadge isDemo={p.isDemo} />
              {p.teamName ? (
                <Link href={`/teams/${p.teamId}`} className="text-muted-foreground hover:text-primary">
                  · {p.teamName}
                </Link>
              ) : null}
              {p.groupName ? <span className="text-muted-foreground">· in {p.groupName}</span> : null}
              <span className="ml-auto text-xs text-muted-foreground">{relativeTime(p.createdAt)}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{p.body}</p>
            {p.matchId ? (
              <Link href={`/matches/${p.matchId}`} className="mt-2 block rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs hover:border-primary/40">
                <span className="font-medium">{p.matchTitle ?? "Match"}</span>
                {p.resultSummary ? <span className="text-muted-foreground"> — {p.resultSummary}</span> : null}
              </Link>
            ) : null}
            {p.mediaUrls?.length ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                {p.mediaUrls.map((u) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={u} src={u} alt="" className="rounded-lg object-cover" />
                ))}
              </div>
            ) : null}
            <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
              <button
                className={`inline-flex items-center gap-1 ${p.likedByMe ? "text-live" : "hover:text-foreground"}`}
                disabled={!user || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api.post(`/posts/${p.id}/like`, {});
                    onChanged();
                  } catch (err) {
                    toast.error(errorMessage(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Heart className={`size-4 ${p.likedByMe ? "fill-current" : ""}`} /> {p.likeCount}
              </button>
              <Link href={`/community/posts/${p.id}`} className="inline-flex items-center gap-1 hover:text-foreground">
                <MessageCircle className="size-4" /> {p.commentCount}
              </Link>
              {user && user.id !== p.authorId ? <ReportButton targetType="post" targetId={p.id} /> : null}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function ReportButton({ targetType, targetId }: { targetType: string; targetId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className="ml-auto hover:text-foreground">Report</button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report content</DialogTitle>
        </DialogHeader>
        <Field label="Reason">
          <select className="flex h-10 w-full rounded-lg border border-input bg-background/60 px-3 text-sm" value={reason} onChange={(e) => setReason(e.target.value)}>
            {["spam", "abuse", "harassment", "fake_data", "inappropriate_content", "other"].map((r) => (
              <option key={r} value={r}>
                {r.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Details (optional)">
          <Textarea rows={3} value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api.post("/reports", { targetType, targetId, reason, details: details || undefined });
              toast.success("Reported — a moderator will review it");
              setOpen(false);
            } catch (err) {
              toast.error(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          Submit report
        </Button>
      </DialogContent>
    </Dialog>
  );
}

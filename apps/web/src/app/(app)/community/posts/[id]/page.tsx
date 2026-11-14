"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { type Post, PostCard } from "@/components/community/post-card";
import { ErrorState, ListSkeleton, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { relativeTime } from "@/lib/utils";

interface PostDetail extends Post {
  comments: { id: string; authorId: string; authorName: string; authorAvatar: string | null; body: string; createdAt: string }[];
}

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: p, error, loading, refetch } = useApi<PostDetail>(`/posts/${id}`, { deps: [user?.id] });
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  if (loading && !p) return <ListSkeleton rows={3} />;
  if (error || !p) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={{ href: "/community", label: "Community" }} title="Post" />
      <PostCard post={p} onChanged={refetch} />
      <Card className="mt-4">
        <CardContent className="grid gap-3 p-4">
          <div className="text-sm font-semibold">Comments ({p.comments.length})</div>
          {p.comments.map((c) => (
            <div key={c.id} className="flex gap-2 text-sm">
              <Avatar name={c.authorName} src={c.authorAvatar} size="sm" />
              <div className="min-w-0 flex-1 rounded-lg bg-muted/40 px-3 py-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{c.authorName}</span>
                  <span>{relativeTime(c.createdAt)}</span>
                </div>
                <p className="mt-0.5 whitespace-pre-wrap">{c.body}</p>
              </div>
            </div>
          ))}
          {user ? (
            <div className="grid gap-2">
              <Textarea rows={2} placeholder="Write a comment" value={body} onChange={(e) => setBody(e.target.value)} />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={!body.trim()}
                  loading={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await api.post(`/posts/${p.id}/comments`, { body: body.trim() });
                      setBody("");
                      refetch();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Comment
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

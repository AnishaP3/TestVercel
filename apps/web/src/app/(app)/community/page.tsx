"use client";

import { MessageCircle, Plus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { type Post, PostCard } from "@/components/community/post-card";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";

interface Group {
  id: string;
  name: string;
  description: string | null;
  city: string | null;
  country: string | null;
  isPrivate: boolean;
  memberCount: number;
  isMember?: boolean;
  createdAt: string;
}

export default function CommunityPage() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader title="Community" description="Match-day posts, team walls, local groups and the people you follow. Moderation tools (report, block) are on every post." />
      <Tabs defaultValue={user ? "following" : "public"}>
        <TabsList>
          {user ? <TabsTrigger value="following">Following</TabsTrigger> : null}
          <TabsTrigger value="public">Public</TabsTrigger>
          <TabsTrigger value="groups">Groups</TabsTrigger>
        </TabsList>
        {user ? (
          <TabsContent value="following">
            <Feed scope="following" />
          </TabsContent>
        ) : null}
        <TabsContent value="public">
          <Feed scope="public" />
        </TabsContent>
        <TabsContent value="groups">
          <Groups />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Feed({ scope }: { scope: "following" | "public" }) {
  const { user } = useAuth();
  const feed = useApi<Post[]>("/feed", { query: { scope, pageSize: 30 }, deps: [user?.id, scope] });
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      {user ? <Composer onPosted={feed.refetch} /> : null}
      {feed.loading && !feed.data ? (
        <ListSkeleton rows={4} />
      ) : feed.error ? (
        <ErrorState error={feed.error} onRetry={feed.refetch} />
      ) : !feed.data?.length ? (
        <EmptyState icon={MessageCircle} title={scope === "following" ? "Nothing from people you follow yet" : "No public posts yet"} description={scope === "following" ? "Follow players and teams from their pages, or switch to the public feed." : "Be the first to post — a match recap, a call for players, a photo from the nets."} />
      ) : (
        feed.data.map((p) => <PostCard key={p.id} post={p} onChanged={feed.refetch} />)
      )}
    </div>
  );
}

function Composer({ onPosted, groupId, teamId }: { onPosted: () => void; groupId?: string; teamId?: string }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardContent className="grid gap-2 p-4">
        <Textarea rows={3} placeholder="Share a result, a milestone, or a call for players…" value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} />
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{body.length}/4000</span>
          <Button
            size="sm"
            disabled={!body.trim()}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.post("/posts", { body: body.trim(), groupId: groupId ?? null, teamId: teamId ?? null });
                setBody("");
                onPosted();
              } catch (err) {
                toast.error(errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            Post
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Groups() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const groups = useApi<Group[]>("/groups", { query: { q: q || undefined, pageSize: 30 }, deps: [user?.id, q] });
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input placeholder="Search groups" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        {user ? <NewGroupDialog onCreated={groups.refetch} /> : null}
      </div>
      {groups.loading && !groups.data ? (
        <ListSkeleton rows={4} />
      ) : groups.error ? (
        <ErrorState error={groups.error} onRetry={groups.refetch} />
      ) : !groups.data?.length ? (
        <EmptyState icon={Users} title="No groups yet" description="Create one for your city, league or club." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {groups.data.map((g) => (
            <Card key={g.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{g.name}</h3>
                  <div className="text-xs text-muted-foreground">
                    {[g.city, g.country].filter(Boolean).join(", ") || "Everywhere"} · {g.memberCount} members
                  </div>
                </div>
                {g.isPrivate ? <Badge variant="muted">Private</Badge> : null}
              </div>
              {g.description ? <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{g.description}</p> : null}
              {user ? (
                <Button
                  size="sm"
                  variant={g.isMember ? "outline" : "default"}
                  className="mt-3"
                  loading={busy === g.id}
                  onClick={async () => {
                    setBusy(g.id);
                    try {
                      await api.post(`/groups/${g.id}/join`, {});
                      groups.refetch();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  {g.isMember ? "Leave" : "Join"}
                </Button>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function NewGroupDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: "", description: "", city: "", country: "", isPrivate: false });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" /> New group
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create a group</DialogTitle>
        </DialogHeader>
        <Field label="Name">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Description">
          <Textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="City">
            <Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
          </Field>
          <Field label="Country">
            <Input value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.isPrivate} onChange={(e) => setF({ ...f, isPrivate: e.target.checked })} className="accent-[var(--primary)]" /> Private (invite only)
        </label>
        <Button
          loading={busy}
          disabled={f.name.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            try {
              await api.post("/groups", { name: f.name, description: f.description || null, city: f.city || null, country: f.country || null, isPrivate: f.isPrivate });
              toast.success("Group created");
              setOpen(false);
              onCreated();
            } catch (err) {
              toast.error(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          Create
        </Button>
      </DialogContent>
    </Dialog>
  );
}

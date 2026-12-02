"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { PlayingRole, TeamMemberRole } from "@smart-cricket/types";
import { AlertTriangle, Check, Mail, Megaphone, Search, Settings2, Trash2, UserPlus, Users, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Textarea, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar, Checkbox } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, ListSkeleton, Notice, PageHeader } from "@/components/shared/states";
import { TeamForm } from "@/components/forms/team-form";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { api, errorMessage } from "@/lib/api";
import type { PlayerSummary } from "@/lib/types";
import { humanize, relativeTime } from "@/lib/utils";
import { MANAGER_ROLES, type TeamDetail, type TeamMember } from "../page";

interface Invitation {
  id: string;
  invitedUserId: string | null;
  invitedEmail: string | null;
  invitedName: string | null;
  invitedByName: string;
  role: string;
  playingRole: string | null;
  status: string;
  expiresAt: string;
  createdAt: string;
  token: string;
}
interface JoinRequest {
  id: string;
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  city: string | null;
  primaryRole: string | null;
  skillLevel: string | null;
  careerRating: number | string | null;
  playingRole: string | null;
  message: string | null;
  createdAt: string;
}
interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  authorName: string;
  createdAt: string;
}

function InvitePanel({ teamId, onDone }: { teamId: string; onDone: () => void }) {
  const [mode, setMode] = React.useState<"search" | "email">("search");
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q, 300);
  const results = useApi<PlayerSummary[]>(mode === "search" && dq.length >= 2 ? "/players" : null, { query: { q: dq, pageSize: 8 } });
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<string>("player");
  const [playingRole, setPlayingRole] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);

  const invite = async (target: { userId?: string; email?: string }, label: string) => {
    setBusy(target.userId ?? target.email ?? "x");
    try {
      await api.post(`/teams/${teamId}/invitations`, { ...target, role, playingRole: playingRole || undefined, message: message || undefined });
      toast.success(`Invitation sent to ${label}`);
      setEmail("");
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserPlus className="size-4" /> Invite players
        </CardTitle>
        <CardDescription>Search registered players or invite by e-mail. Invitations expire after 14 days.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Team role">
            <NativeSelect value={role} onChange={(e) => setRole(e.target.value)}>
              {TeamMemberRole.options
                .filter((r) => r !== "owner")
                .map((r) => (
                  <option key={r} value={r}>
                    {humanize(r)}
                  </option>
                ))}
            </NativeSelect>
          </Field>
          <Field label="Playing role">
            <NativeSelect value={playingRole} onChange={(e) => setPlayingRole(e.target.value)}>
              <option value="">Not specified</option>
              {PlayingRole.options.map((r) => (
                <option key={r} value={r}>
                  {humanize(r)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Message" hint="Optional">
            <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} placeholder="Come play Sundays with us" />
          </Field>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={mode === "search" ? "secondary" : "outline"} onClick={() => setMode("search")}>
            <Search /> Player directory
          </Button>
          <Button size="sm" variant={mode === "email" ? "secondary" : "outline"} onClick={() => setMode("email")}>
            <Mail /> By e-mail
          </Button>
        </div>
        {mode === "search" ? (
          <div className="flex flex-col gap-2">
            <Input placeholder="Search players by name" value={q} onChange={(e) => setQ(e.target.value)} />
            {results.loading ? <p className="text-xs text-muted-foreground">Searching…</p> : null}
            {results.data?.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {results.data.map((p) => (
                  <li key={p.userId} className="flex items-center justify-between gap-3 p-2.5">
                    <div className="flex items-center gap-2">
                      <Avatar name={p.displayName} src={p.photoUrl ?? p.avatarUrl} size="sm" />
                      <div>
                        <p className="text-sm font-medium">{p.displayName}</p>
                        <p className="text-xs text-muted-foreground">
                          {humanize(p.primaryRole)} · {humanize(p.skillLevel)}
                          {p.city ? ` · ${p.city}` : ""}
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" loading={busy === p.userId} onClick={() => invite({ userId: p.userId }, p.displayName)}>
                      Invite
                    </Button>
                  </li>
                ))}
              </ul>
            ) : dq.length >= 2 && results.data ? (
              <p className="text-xs text-muted-foreground">No searchable players match “{dq}”. Try inviting by e-mail.</p>
            ) : null}
          </div>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (email) void invite({ email: email.trim().toLowerCase() }, email);
            }}
          >
            <Input type="email" required placeholder="player@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" loading={busy === email}>
              Send invite
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

export default function ManageTeamPage() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const team = useApi<TeamDetail>(`/teams/${id}`);
  const t = team.data;
  const isManager = Boolean(t?.viewerMembership && MANAGER_ROLES.includes(t.viewerMembership.role));
  const isOwner = t?.viewerMembership?.role === "owner";
  const invitations = useApi<Invitation[]>(isManager ? `/teams/${id}/invitations` : null);
  const requests = useApi<JoinRequest[]>(isManager ? `/teams/${id}/join-requests` : null);
  const announcements = useApi<Announcement[]>(isManager ? `/teams/${id}/announcements` : null);
  const [annTitle, setAnnTitle] = React.useState("");
  const [annBody, setAnnBody] = React.useState("");
  const [annPinned, setAnnPinned] = React.useState(false);
  const [posting, setPosting] = React.useState(false);
  const [transferTo, setTransferTo] = React.useState("");

  const act = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    try {
      await fn();
      toast.success(ok);
      after?.();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const updateMember = (m: TeamMember, patch: Record<string, unknown>) => act(() => api.patch(`/teams/${id}/members/${m.userId}`, patch), `${m.fullName} updated`, team.refetch);
  const removeMember = (m: TeamMember) => {
    if (!confirm(`Remove ${m.fullName} from the team?`)) return;
    void act(() => api.delete(`/teams/${id}/members/${m.userId}`), `${m.fullName} removed`, team.refetch);
  };

  const postAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setPosting(true);
    await act(() => api.post(`/teams/${id}/announcements`, { title: annTitle, body: annBody, pinned: annPinned }), "Announcement posted to all members", () => {
      setAnnTitle("");
      setAnnBody("");
      setAnnPinned(false);
      void announcements.refetch();
    });
    setPosting(false);
  };

  if (team.error) return <ErrorState message={team.error} retry={team.refetch} />;
  if (!t) return <ListSkeleton rows={5} />;
  if (!isManager)
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Managers only"
        description="Only the owner, captain, vice-captain or a manager can manage this team."
        action={
          <Button asChild size="sm" variant="secondary">
            <Link href={`/teams/${id}`}>Back to team</Link>
          </Button>
        }
      />
    );

  const pendingInvites = invitations.data?.filter((i) => i.status === "pending") ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={
          <Link href={`/teams/${id}`} className="hover:underline">
            ← {t.name}
          </Link>
        }
        title="Manage team"
        description={`${t.members.length} active members · ${pendingInvites.length} pending invitation${pendingInvites.length === 1 ? "" : "s"} · ${requests.data?.length ?? 0} join request${(requests.data?.length ?? 0) === 1 ? "" : "s"}`}
        actions={
          <Button asChild>
            <Link href={`/matches/new?teamA=${id}`}>Schedule match</Link>
          </Button>
        }
      />
      {sp.get("welcome") ? <Notice tone="success" title="Your team is live">Invite your squad below. Each invited player gets a notification (and an e-mail once e-mail delivery is configured).</Notice> : null}

      <Tabs defaultValue={typeof window !== "undefined" && window.location.hash === "#announcements" ? "announcements" : "squad"}>
        <TabsList>
          <TabsTrigger value="squad">
            <Users className="size-4" /> Squad & invitations
          </TabsTrigger>
          <TabsTrigger value="requests">
            Join requests {requests.data?.length ? <Badge variant="live" className="ml-1">{requests.data.length}</Badge> : null}
          </TabsTrigger>
          <TabsTrigger value="announcements">
            <Megaphone className="size-4" /> Announcements
          </TabsTrigger>
          <TabsTrigger value="settings">
            <Settings2 className="size-4" /> Settings
          </TabsTrigger>
        </TabsList>

        <TabsContent value="squad" className="mt-4 flex flex-col gap-6">
          <InvitePanel teamId={id} onDone={() => void invitations.refetch()} />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active members</CardTitle>
              <CardDescription>Set team roles (captain, vice-captain, manager), playing roles and jersey numbers. Ownership is transferred in Settings.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y divide-border">
                {t.members.map((m) => {
                  const self = m.userId === user?.id;
                  const ownerRow = m.role === "owner";
                  return (
                    <li key={m.userId} className="grid gap-3 p-3 sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-center">
                      <div className="flex items-center gap-2">
                        <Avatar name={m.fullName} src={m.avatarUrl} size="sm" />
                        <div>
                          <p className="text-sm font-medium">
                            {m.fullName}
                            {self ? <span className="ml-1 text-xs text-muted-foreground">(you)</span> : null}
                          </p>
                          <p className="text-xs text-muted-foreground">Joined {relativeTime(m.joinedAt)}</p>
                        </div>
                      </div>
                      <NativeSelect className="h-9 w-40" value={m.role} disabled={ownerRow || !isOwner && m.role === "captain" && !self} onChange={(e) => updateMember(m, { role: e.target.value })} aria-label="Team role">
                        {ownerRow ? <option value="owner">Owner</option> : null}
                        {TeamMemberRole.options
                          .filter((r) => r !== "owner")
                          .map((r) => (
                            <option key={r} value={r}>
                              {humanize(r)}
                            </option>
                          ))}
                      </NativeSelect>
                      <NativeSelect className="h-9 w-40" value={m.playingRole ?? ""} onChange={(e) => updateMember(m, { playingRole: e.target.value || null })} aria-label="Playing role">
                        <option value="">Playing role…</option>
                        {PlayingRole.options.map((r) => (
                          <option key={r} value={r}>
                            {humanize(r)}
                          </option>
                        ))}
                      </NativeSelect>
                      <Input className="h-9 w-20" type="number" min={0} max={999} placeholder="#" defaultValue={m.jerseyNumber ?? ""} onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); if (v !== m.jerseyNumber) void updateMember(m, { jerseyNumber: v }); }} aria-label="Jersey number" />
                      <Button size="icon-sm" variant="ghost" disabled={ownerRow} onClick={() => removeMember(m)} aria-label={`Remove ${m.fullName}`}>
                        <Trash2 className="size-4" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Invitations</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {invitations.loading && !invitations.data ? <ListSkeleton rows={2} className="p-3" /> : null}
              {invitations.data?.length ? (
                <ul className="divide-y divide-border">
                  {invitations.data.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                      <div>
                        <p className="font-medium">{i.invitedName ?? i.invitedEmail}</p>
                        <p className="text-xs text-muted-foreground">
                          {humanize(i.role)}
                          {i.playingRole ? ` · ${humanize(i.playingRole)}` : ""} · by {i.invitedByName} · {relativeTime(i.createdAt)}
                          {i.status === "pending" ? ` · expires ${relativeTime(i.expiresAt)}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={i.status === "pending" ? "warning" : i.status === "accepted" ? "success" : "muted"}>{humanize(i.status)}</Badge>
                        {i.status === "pending" ? (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard.writeText(`${window.location.origin}/invitations/${i.token}`); toast.success("Invitation link copied"); }}>
                              Copy link
                            </Button>
                            <Button size="icon-sm" variant="ghost" aria-label="Revoke" onClick={() => act(() => api.delete(`/teams/${id}/invitations/${i.id}`), "Invitation revoked", invitations.refetch)}>
                              <X className="size-4" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : invitations.data ? (
                <p className="p-4 text-sm text-muted-foreground">No invitations sent yet.</p>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="requests" className="mt-4">
          {requests.loading && !requests.data ? <ListSkeleton rows={2} /> : null}
          {requests.data?.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {requests.data.map((r) => (
                <Card key={r.id}>
                  <CardContent className="flex flex-col gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={r.fullName} src={r.avatarUrl} />
                      <div>
                        <Link href={`/players/${r.userId}`} className="font-medium hover:underline">
                          {r.fullName}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {[r.primaryRole && humanize(r.primaryRole), r.skillLevel && humanize(r.skillLevel), r.city].filter(Boolean).join(" · ")}
                          {r.careerRating ? ` · rating ${Number(r.careerRating).toFixed(0)}` : ""}
                        </p>
                      </div>
                    </div>
                    {r.message ? <p className="text-sm text-muted-foreground">“{r.message}”</p> : null}
                    <p className="text-xs text-muted-foreground">
                      Wants to play as {r.playingRole ? humanize(r.playingRole) : "any role"} · {relativeTime(r.createdAt)}
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => act(() => api.post(`/teams/${id}/join-requests/${r.id}/decide`, { decision: "accepted" }), `${r.fullName} joined the team`, () => { void requests.refetch(); void team.refetch(); })}>
                        <Check /> Approve
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => act(() => api.post(`/teams/${id}/join-requests/${r.id}/decide`, { decision: "declined" }), "Request declined", requests.refetch)}>
                        Decline
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : requests.data ? (
            <EmptyState title="No pending join requests" description={t.isRecruiting ? "Your team is marked as recruiting, so players can find you in the directory." : "Turn on “Open to new players” in Settings to receive requests."} />
          ) : null}
        </TabsContent>

        <TabsContent value="announcements" className="mt-4 flex flex-col gap-6" id="announcements">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Post an announcement</CardTitle>
              <CardDescription>Every active member receives a notification.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={postAnnouncement} className="flex flex-col gap-3">
                <Field label="Title" required>
                  <Input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} required minLength={2} maxLength={120} />
                </Field>
                <Field label="Message" required>
                  <Textarea rows={4} value={annBody} onChange={(e) => setAnnBody(e.target.value)} required maxLength={4000} />
                </Field>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={annPinned} onCheckedChange={(v) => setAnnPinned(v === true)} /> Pin to the top
                </label>
                <Button type="submit" className="self-start" loading={posting}>
                  Post announcement
                </Button>
              </form>
            </CardContent>
          </Card>
          {announcements.data?.length ? (
            <ul className="grid gap-3">
              {announcements.data.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4">
                  <div>
                    <p className="font-semibold">
                      {a.pinned ? <Badge variant="gold" className="mr-2">Pinned</Badge> : null}
                      {a.title}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{a.body}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {a.authorName} · {relativeTime(a.createdAt)}
                    </p>
                  </div>
                  <Button size="icon-sm" variant="ghost" aria-label="Delete announcement" onClick={() => act(() => api.delete(`/teams/${id}/announcements/${a.id}`), "Announcement deleted", announcements.refetch)}>
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </TabsContent>

        <TabsContent value="settings" className="mt-4 flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Team details</CardTitle>
            </CardHeader>
            <CardContent>
              <TeamForm team={t} onSaved={() => void team.refetch()} />
            </CardContent>
          </Card>
          {isOwner ? (
            <Card className="border-amber-500/30">
              <CardHeader>
                <CardTitle className="text-base">Ownership & lifecycle</CardTitle>
                <CardDescription>Only the owner can transfer ownership or deactivate the team. Match history is always retained.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="Transfer ownership to" className="min-w-60">
                    <NativeSelect value={transferTo} onChange={(e) => setTransferTo(e.target.value)}>
                      <option value="">Choose a member</option>
                      {t.members
                        .filter((m) => m.userId !== user?.id)
                        .map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.fullName} ({humanize(m.role)})
                          </option>
                        ))}
                    </NativeSelect>
                  </Field>
                  <Button variant="outline" disabled={!transferTo} onClick={() => { if (confirm("Transfer ownership? You will become a regular member.")) void act(() => api.post(`/teams/${id}/transfer-ownership`, { userId: transferTo }), "Ownership transferred", () => router.push(`/teams/${id}`)); }}>
                    Transfer
                  </Button>
                </div>
                <div>
                  <Button variant="destructive" onClick={() => { if (confirm("Deactivate this team? It will be hidden from directories; matches and statistics are kept.")) void act(() => api.delete(`/teams/${id}`), "Team deactivated", () => router.push("/teams?mine=1")); }}>
                    Deactivate team
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

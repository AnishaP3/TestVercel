"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { MATCH_FORMAT_LABELS } from "@smart-cricket/types";
import { ArrowDown, ArrowUp, CalendarDays, ClipboardList, Copy, Lock, Mail, MapPin, Search, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Checkbox, Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ErrorState, ListSkeleton, Notice, PageHeader, SectionTitle } from "@/components/shared/states";
import { DemoBadge, StatusPill } from "@/components/shared";
import { api, errorMessage } from "@/lib/api";
import { useApi, useDebounced } from "@/lib/hooks";
import { useAuth } from "@/lib/auth/context";
import type { PlayerSummary } from "@/lib/types";
import type { MatchDetailPayload, MatchPlayerRow } from "@/components/scoring/types";
import { TERMINAL_STATES } from "@/components/scoring/types";
import { cn, formatDateTime, humanize } from "@/lib/utils";

interface SquadMember {
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  role: string;
  playingRole: string | null;
  primaryRole: string | null;
  status: string;
}

interface TeamSquadPayload {
  id: string;
  name: string;
  members: SquadMember[];
}

interface Selection {
  playerId: string;
  isPlayingXi: boolean;
  isCaptain: boolean;
  isWicketkeeper: boolean;
}

const OFFICIAL_ROLES = ["scorer", "umpire", "referee", "volunteer"] as const;
const SETUP_EDITABLE = new Set(["draft", "scheduled", "toss"]);

export default function MatchSetupPage() {
  return (
    <React.Suspense fallback={<ListSkeleton rows={4} />}>
      <MatchSetupInner />
    </React.Suspense>
  );
}

function MatchSetupInner() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const justCreated = search.get("created") === "1";
  const { user } = useAuth();
  const match = useApi<MatchDetailPayload>(`/matches/${id}`, { deps: [user?.id] });

  if (match.loading && !match.data) return <ListSkeleton rows={4} />;
  if (match.error || !match.data) return <ErrorState message={errorMessage(match.error, "Could not load this match — check that the API is running")} retry={match.refetch} />;
  const m = match.data;
  const editable = SETUP_EDITABLE.has(m.status) && m.viewer.canManage;
  const terminal = TERMINAL_STATES.has(m.status);

  return (
    <>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <Link href={`/matches/${m.id}`} className="hover:text-foreground">
              Match
            </Link>
            <span>·</span>
            <span>{MATCH_FORMAT_LABELS[m.format] ?? m.format}</span>
            {m.oversPerInnings ? <span>· {m.oversPerInnings} overs</span> : null}
          </span>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            Match setup <DemoBadge isDemo={m.isDemo} />
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-medium text-foreground">
              {m.teamAName} v {m.teamBName}
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-3.5" /> {formatDateTime(m.scheduledAt)}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" /> {m.venueName ?? m.groundName ?? "Venue TBC"}
              {m.city ? `, ${m.city}` : ""}
            </span>
            <StatusPill status={m.status} />
          </span>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={`/matches/${m.id}`}>Match page</Link>
            </Button>
            {m.viewer.canScore && !terminal ? (
              <Button asChild>
                <Link href={`/matches/${m.id}/score`}>
                  <ClipboardList /> Open scoring console
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      {justCreated ? (
        <Notice tone="success" title="Match created">
          Confirm each side&apos;s playing list, assign a scorer and umpires, then open the scoring console when the toss is about to happen. Everything here can be changed until the match goes live.
        </Notice>
      ) : null}
      {!editable && !terminal ? (
        <Notice tone="info" title={m.viewer.canManage ? "Playing lists are locked" : "Read-only"}>
          {m.viewer.canManage ? "The match is live — use substitute events from the scoring console to change the fielding side." : "Only the match creator, team managers or tournament organisers can change the setup."}
        </Notice>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <SquadEditor match={m} teamId={m.teamAId} teamName={m.teamAName} editable={editable} onSaved={match.refetch} />
        <SquadEditor match={m} teamId={m.teamBId} teamName={m.teamBName} editable={editable} onSaved={match.refetch} />
      </div>

      <OfficialsPanel match={m} editable={m.viewer.canManage && !terminal} onChanged={match.refetch} />
    </>
  );
}

/* ───────────────────────────── squads ───────────────────────────── */

function SquadEditor({ match, teamId, teamName, editable, onSaved }: { match: MatchDetailPayload; teamId: string; teamName: string; editable: boolean; onSaved: () => void }) {
  const team = useApi<TeamSquadPayload>(`/teams/${teamId}`);
  const playersPerSide = match.config.playersPerSide;
  const existing = React.useMemo(() => match.players.filter((p) => p.teamId === teamId), [match.players, teamId]);

  const [order, setOrder] = React.useState<Selection[]>([]);
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Initialise from the saved match list (or every active member when nothing is saved yet).
  React.useEffect(() => {
    if (!team.data) return;
    const active = team.data.members.filter((mem) => mem.status === "active");
    const fromMatch: Selection[] = [...existing]
      .sort((a, b) => (a.battingOrder ?? 99) - (b.battingOrder ?? 99) || a.fullName.localeCompare(b.fullName))
      .map((p) => ({ playerId: p.playerId, isPlayingXi: p.isPlayingXi, isCaptain: p.isCaptain, isWicketkeeper: p.isWicketkeeper }));
    const known = new Set(fromMatch.map((p) => p.playerId));
    const rest: Selection[] = active.filter((mem) => !known.has(mem.userId)).map((mem) => ({ playerId: mem.userId, isPlayingXi: false, isCaptain: false, isWicketkeeper: false }));
    setOrder([...fromMatch, ...rest]);
    setDirty(false);
  }, [team.data, existing]);

  const memberById = React.useMemo(() => new Map((team.data?.members ?? []).map((mem) => [mem.userId, mem])), [team.data]);
  const matchRowById = React.useMemo(() => new Map(existing.map((p) => [p.playerId, p])), [existing]);
  const xi = order.filter((p) => p.isPlayingXi);
  const bench = order.filter((p) => !p.isPlayingXi);

  function update(playerId: string, patch: Partial<Selection>) {
    setOrder((prev) =>
      prev.map((p) => {
        if (p.playerId !== playerId) {
          // captain / keeper are exclusive
          if (patch.isCaptain) return { ...p, isCaptain: false };
          if (patch.isWicketkeeper) return { ...p, isWicketkeeper: false };
          return p;
        }
        return { ...p, ...patch };
      }),
    );
    setDirty(true);
  }

  function move(playerId: string, dir: -1 | 1) {
    setOrder((prev) => {
      const xiIds = prev.filter((p) => p.isPlayingXi).map((p) => p.playerId);
      const i = xiIds.indexOf(playerId);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= xiIds.length) return prev;
      const swapped = [...xiIds];
      [swapped[i], swapped[j]] = [swapped[j]!, swapped[i]!];
      const byId = new Map(prev.map((p) => [p.playerId, p]));
      return [...swapped.map((pid) => byId.get(pid)!), ...prev.filter((p) => !p.isPlayingXi)];
    });
    setDirty(true);
  }

  async function save() {
    if (xi.length === 0) {
      toast.error("Select at least one player for the playing side");
      return;
    }
    if (xi.length > playersPerSide) {
      toast.error(`At most ${playersPerSide} players can be in the playing side`);
      return;
    }
    setSaving(true);
    try {
      const players = [
        ...xi.map((p, i) => ({ playerId: p.playerId, isPlayingXi: true, isSubstitute: false, isCaptain: p.isCaptain, isWicketkeeper: p.isWicketkeeper, battingOrder: i + 1 })),
        ...bench.map((p) => ({ playerId: p.playerId, isPlayingXi: false, isSubstitute: true, isCaptain: false, isWicketkeeper: false, battingOrder: null })),
      ];
      await api.put(`/matches/${match.id}/players`, { teamId, players });
      toast.success(`${teamName}: playing list saved`);
      setDirty(false);
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (team.loading && !team.data) return <ListSkeleton rows={3} />;
  if (team.error || !team.data) return <ErrorState message={errorMessage(team.error, "Could not load the squad")} retry={team.refetch} />;

  const captain = xi.find((p) => p.isCaptain);
  const keeper = xi.find((p) => p.isWicketkeeper);
  const complete = xi.length === playersPerSide;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-primary" /> {teamName}
            </CardTitle>
            <CardDescription>
              {xi.length}/{playersPerSide} in the playing side · {captain ? `C: ${memberById.get(captain.playerId)?.fullName ?? "—"}` : "no captain"} · {keeper ? `WK: ${memberById.get(keeper.playerId)?.fullName ?? "—"}` : "no keeper"}
            </CardDescription>
          </div>
          <Badge variant={complete ? "default" : "muted"}>{complete ? "Full side" : `${playersPerSide - xi.length} short`}</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!editable ? (
          <ReadOnlySquad rows={existing} />
        ) : (
          <>
            <div>
              <SectionTitle title="Playing side (batting order)" hint="Use the arrows to set the batting order. C = captain, WK = wicketkeeper." />
              {xi.length ? (
                <ol className="mt-2 flex flex-col divide-y divide-border/60 rounded-xl border border-border/70">
                  {xi.map((p, i) => {
                    const mem = memberById.get(p.playerId);
                    const row = matchRowById.get(p.playerId);
                    return (
                      <li key={p.playerId} className="flex items-center gap-2 px-3 py-2 text-sm">
                        <span className="w-5 font-mono text-xs text-muted-foreground">{i + 1}</span>
                        <Avatar name={mem?.fullName ?? "?"} src={mem?.avatarUrl ?? null} size="sm" />
                        <span className="min-w-0 flex-1 truncate">
                          {mem?.fullName ?? "Unknown player"}
                          <span className="ml-2 text-xs text-muted-foreground">{humanize(mem?.playingRole ?? mem?.primaryRole ?? "")}</span>
                          {row && !row.confirmed ? <span className="ml-2 text-[10px] uppercase text-amber-300">unconfirmed</span> : null}
                        </span>
                        <ToggleChip active={p.isCaptain} onClick={() => update(p.playerId, { isCaptain: !p.isCaptain })} title="Captain">
                          C
                        </ToggleChip>
                        <ToggleChip active={p.isWicketkeeper} onClick={() => update(p.playerId, { isWicketkeeper: !p.isWicketkeeper })} title="Wicketkeeper">
                          WK
                        </ToggleChip>
                        <Button variant="ghost" size="icon-sm" onClick={() => move(p.playerId, -1)} disabled={i === 0} aria-label="Move up">
                          <ArrowUp />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => move(p.playerId, 1)} disabled={i === xi.length - 1} aria-label="Move down">
                          <ArrowDown />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => update(p.playerId, { isPlayingXi: false, isCaptain: false, isWicketkeeper: false })} aria-label="Move to bench">
                          <Trash2 />
                        </Button>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="mt-2 rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">Nobody selected yet — tick players from the squad below.</p>
              )}
            </div>

            <div>
              <SectionTitle title={`Squad (${bench.length} available)`} hint="Active team members not in the playing side are saved as substitutes." />
              {bench.length ? (
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {bench.map((p) => {
                    const mem = memberById.get(p.playerId);
                    return (
                      <li key={p.playerId}>
                        <label className={cn("flex cursor-pointer items-center gap-2 rounded-lg border border-border/60 px-2.5 py-1.5 text-sm hover:bg-accent/50", xi.length >= playersPerSide && "opacity-60")}>
                          <Checkbox checked={false} disabled={xi.length >= playersPerSide} onCheckedChange={() => update(p.playerId, { isPlayingXi: true })} />
                          <Avatar name={mem?.fullName ?? "?"} src={mem?.avatarUrl ?? null} size="sm" />
                          <span className="min-w-0 flex-1 truncate">{mem?.fullName ?? "Unknown player"}</span>
                          <span className="text-xs text-muted-foreground">{humanize(mem?.playingRole ?? mem?.primaryRole ?? "")}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">Every active member is in the playing side.</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
              <p className="text-xs text-muted-foreground">
                Need more players?{" "}
                <Link href={`/teams/${teamId}/manage`} className="text-primary hover:underline">
                  Invite them to {teamName}
                </Link>{" "}
                first — only active members can be selected.
              </p>
              <Button onClick={save} loading={saving} disabled={!dirty && existing.length > 0}>
                Save playing list
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ReadOnlySquad({ rows }: { rows: MatchPlayerRow[] }) {
  const xi = rows.filter((r) => r.isPlayingXi).sort((a, b) => (a.battingOrder ?? 99) - (b.battingOrder ?? 99));
  const subs = rows.filter((r) => !r.isPlayingXi);
  if (!rows.length) return <p className="text-sm text-muted-foreground">Squad not announced.</p>;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ol className="flex flex-col divide-y divide-border/60 rounded-xl border border-border/70">
        {xi.map((p, i) => (
          <li key={p.playerId} className="flex items-center gap-2 px-3 py-2">
            <span className="w-5 font-mono text-xs text-muted-foreground">{i + 1}</span>
            <Avatar name={p.fullName} src={p.avatarUrl} size="sm" />
            <span className="min-w-0 flex-1 truncate">{p.fullName}</span>
            {p.isCaptain ? <Badge variant="secondary">C</Badge> : null}
            {p.isWicketkeeper ? <Badge variant="secondary">WK</Badge> : null}
          </li>
        ))}
      </ol>
      {subs.length ? <p className="text-xs text-muted-foreground">Substitutes: {subs.map((s) => s.fullName).join(", ")}</p> : null}
    </div>
  );
}

function ToggleChip({ active, onClick, title, children }: { active: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase transition-colors", active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground")}
    >
      {children}
    </button>
  );
}

/* ───────────────────────────── officials ───────────────────────────── */

function OfficialsPanel({ match, editable, onChanged }: { match: MatchDetailPayload; editable: boolean; onChanged: () => void }) {
  const [role, setRole] = React.useState<(typeof OFFICIAL_ROLES)[number]>("scorer");
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q.trim(), 300);
  const results = useApi<PlayerSummary[]>(editable && dq.length >= 2 ? "/players" : null, { query: { q: dq, pageSize: 8 } });
  const [email, setEmail] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [lastLink, setLastLink] = React.useState<string | null>(null);

  async function assign(userId: string, name: string) {
    setBusy(true);
    try {
      await api.post(`/matches/${match.id}/officials`, { userId, role });
      toast.success(`${name} assigned as ${role} — they will be notified`);
      setQ("");
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function inviteByEmail() {
    setBusy(true);
    try {
      const res = await api.post<{ inviteLink: string }>(`/matches/${match.id}/invitations`, { role, email: email.trim().toLowerCase() });
      setLastLink(res.data.inviteLink);
      toast.success(`Invitation created for ${email.trim()}`);
      setEmail("");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(userId: string, r: string) {
    if (!confirm(`Remove this ${r}?`)) return;
    try {
      await api.delete(`/matches/${match.id}/officials/${userId}/${r}`);
      toast.success("Official removed");
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const scorerAssigned = match.officials.some((o) => o.role === "scorer");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck className="size-4 text-primary" /> Match officials
        </CardTitle>
        <CardDescription>Scorers can open the scoring console; umpires and referees are recorded on the match. Team managers and the match creator can always score.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <div>
          <SectionTitle title={`Assigned (${match.officials.length})`} />
          {match.officials.length ? (
            <ul className="mt-2 flex flex-col divide-y divide-border/60 rounded-xl border border-border/70 text-sm">
              {match.officials.map((o) => (
                <li key={`${o.userId}-${o.role}`} className="flex items-center gap-2 px-3 py-2">
                  <Avatar name={o.fullName} src={o.avatarUrl ?? null} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{o.fullName}</span>
                  <Badge variant="secondary" className="capitalize">
                    {o.role}
                  </Badge>
                  <span className={cn("text-[10px] font-semibold uppercase", o.accepted ? "text-emerald-300" : "text-amber-300")}>{o.accepted ? "accepted" : "pending"}</span>
                  {editable ? (
                    <Button variant="ghost" size="icon-sm" onClick={() => remove(o.userId, o.role)} aria-label="Remove official">
                      <Trash2 />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">No officials assigned yet.</p>
          )}
          {!scorerAssigned ? (
            <p className="mt-2 text-xs text-muted-foreground">No dedicated scorer: the match creator and team managers can still score. Assign a scorer if a neutral official will run the console.</p>
          ) : null}
        </div>

        {editable ? (
          <div className="flex flex-col gap-3">
            <Field label="Role">
              <NativeSelect value={role} onChange={(e) => setRole(e.target.value as (typeof OFFICIAL_ROLES)[number])}>
                {OFFICIAL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {humanize(r)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Find a registered user" hint="Searches public player profiles by name.">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type at least two letters…" className="pl-8" />
              </div>
            </Field>
            {dq.length >= 2 ? (
              results.loading && !results.data ? (
                <ListSkeleton rows={2} />
              ) : results.data?.length ? (
                <ul className="flex flex-col divide-y divide-border/60 rounded-xl border border-border/70 text-sm">
                  {results.data.map((p) => (
                    <li key={p.userId} className="flex items-center gap-2 px-3 py-2">
                      <Avatar name={p.fullName ?? p.displayName} src={p.avatarUrl ?? p.photoUrl} size="sm" />
                      <span className="min-w-0 flex-1 truncate">
                        {p.fullName ?? p.displayName}
                        <span className="ml-2 text-xs text-muted-foreground">{[p.city, p.country].filter(Boolean).join(", ")}</span>
                      </span>
                      <Button size="sm" variant="outline" loading={busy} onClick={() => assign(p.userId, p.fullName ?? p.displayName)}>
                        <UserPlus /> Assign
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No matching users. Invite them by email instead.</p>
              )
            ) : null}
            <Field label="Or invite by email" hint="They receive a link that assigns the role when accepted.">
              <div className="flex gap-2">
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="scorer@example.com" />
                <Button variant="outline" loading={busy} disabled={!email.includes("@")} onClick={inviteByEmail}>
                  <Mail /> Invite
                </Button>
              </div>
            </Field>
            {lastLink ? (
              <div className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-mono">{lastLink}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await navigator.clipboard.writeText(lastLink);
                    toast.success("Invitation link copied");
                  }}
                >
                  <Copy /> Copy
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">
            <Lock className="mt-0.5 size-4 shrink-0" /> Only match managers can assign officials.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

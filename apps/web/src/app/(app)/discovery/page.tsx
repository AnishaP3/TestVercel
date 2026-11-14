"use client";

import { DiscoveryPostType, MATCH_FORMAT_LABELS, MatchFormat, PlayingRole, PracticeDiscipline, SkillLevel } from "@smart-cricket/types";
import { CalendarDays, Clock, Compass, MapPin, Plus, Scale, Sparkles, Swords, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { EMPTY_LOCATION, LocationPicker, type LocationValue } from "@/components/forms/location-picker";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, humanize, pgArray } from "@/lib/utils";

interface Post {
  id: string;
  authorId: string;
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
  teamId: string | null;
  positionsNeeded: string[] | string;
  playersNeeded: number | null;
  discipline: string | null;
  status: string;
  expiresAt: string | null;
  createdAt: string;
  authorName: string;
  authorAvatar: string | null;
  teamName: string | null;
  venueName: string | null;
  responseCount: number;
  distanceKm: number | null;
  isDemo?: boolean;
}

const TYPE_LABEL: Record<string, string> = { find_game: "Find a game", find_opponent: "Find an opponent", find_substitute: "Need a substitute", find_practice_partner: "Practice partner" };

function DiscoveryInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const get = (k: string) => sp.get(k) ?? "";
  const page = Number(sp.get("page") ?? 1);
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    router.replace(`/discovery?${next.toString()}`);
  };
  const posts = useApi<Post[]>("/discovery/posts", {
    query: { type: get("type") || undefined, country: get("country") || undefined, city: get("city") || undefined, format: get("format") || undefined, skillLevel: get("skill") || undefined, position: get("position") || undefined, dateFrom: get("from") || undefined, dateTo: get("to") || undefined, page, pageSize: 20 },
  });

  return (
    <>
      <PageHeader
        eyebrow="Smart Play"
        title="Find a game"
        description="Pickup games, opponents, last-minute substitutes and practice partners near you. Recommendations are rule-based and explain their reasoning — no black box."
        actions={user ? <NewPostDialog onCreated={posts.refetch} initialOpen={sp.get("compose") === "1"} /> : <Button asChild><Link href="/auth/login?next=/discovery">Sign in to post</Link></Button>}
      />
      <Tabs defaultValue={sp.get("tab") ?? "posts"}>
        <TabsList>
          <TabsTrigger value="posts">
            <Compass className="mr-1.5 size-4" /> Posts
          </TabsTrigger>
          <TabsTrigger value="recommend">
            <Sparkles className="mr-1.5 size-4" /> Recommended players
          </TabsTrigger>
          <TabsTrigger value="balance">
            <Scale className="mr-1.5 size-4" /> Balance teams
          </TabsTrigger>
          <TabsTrigger value="challenges">
            <Swords className="mr-1.5 size-4" /> Challenges
          </TabsTrigger>
        </TabsList>

        <TabsContent value="posts">
          <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <NativeSelect value={get("type")} onChange={(e) => set({ type: e.target.value || null })}>
              <option value="">All post types</option>
              {DiscoveryPostType.options.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </NativeSelect>
            <Input placeholder="City" value={get("city")} onChange={(e) => set({ city: e.target.value || null })} />
            <NativeSelect value={get("format")} onChange={(e) => set({ format: e.target.value || null })}>
              <option value="">Any format</option>
              {MatchFormat.options.map((f) => (
                <option key={f} value={f}>
                  {MATCH_FORMAT_LABELS[f]}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect value={get("skill")} onChange={(e) => set({ skill: e.target.value || null })}>
              <option value="">Any skill level</option>
              {SkillLevel.options.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect value={get("position")} onChange={(e) => set({ position: e.target.value || null })}>
              <option value="">Any position</option>
              {PlayingRole.options.map((r) => (
                <option key={r} value={r}>
                  {humanize(r)}
                </option>
              ))}
            </NativeSelect>
            <Input type="date" value={get("from")} onChange={(e) => set({ from: e.target.value || null })} aria-label="From date" />
          </div>
          {posts.loading && !posts.data ? (
            <ListSkeleton rows={5} />
          ) : posts.error ? (
            <ErrorState error={posts.error} onRetry={posts.refetch} />
          ) : !posts.data?.length ? (
            <EmptyState icon={Compass} title="No open posts match" description="Be the first — post a game, opponent request or substitute call-out." />
          ) : (
            <>
              <div className="grid gap-3 lg:grid-cols-2">
                {posts.data.map((p) => (
                  <PostCard key={p.id} post={p} onChanged={posts.refetch} />
                ))}
              </div>
              {posts.meta?.pagination ? <Pagination page={posts.meta.pagination.page} totalPages={posts.meta.pagination.totalPages} onChange={(n) => set({ page: String(n) })} /> : null}
            </>
          )}
        </TabsContent>

        <TabsContent value="recommend">{user ? <Recommendations /> : <EmptyState icon={Sparkles} title="Sign in for recommendations" description="Recommendations use your skill level, roles you need, availability and city." action={<Button asChild><Link href="/auth/login?next=/discovery">Sign in</Link></Button>} />}</TabsContent>
        <TabsContent value="balance">{user ? <BalanceTeams /> : <EmptyState icon={Scale} title="Sign in to balance teams" description="Pick who turned up and get two fair sides from career ratings." action={<Button asChild><Link href="/auth/login?next=/discovery?tab=balance">Sign in</Link></Button>} />}</TabsContent>
        <TabsContent value="challenges">{user ? <Challenges /> : <EmptyState icon={Swords} title="Sign in to see challenges" description="Team captains can challenge other teams and request rematches." />}</TabsContent>
      </Tabs>
    </>
  );
}

function PostCard({ post: p, onChanged }: { post: Post; onChanged: () => void }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const mine = user?.id === p.authorId;
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={p.type === "find_substitute" ? "warning" : "secondary"}>{TYPE_LABEL[p.type] ?? humanize(p.type)}</Badge>
            {p.status !== "open" ? <Badge variant="muted">{humanize(p.status)}</Badge> : null}
            <DemoBadge isDemo={p.isDemo ?? /\(Demo\)/.test(p.title)} />
          </div>
          <h3 className="mt-1.5 font-semibold">{p.title}</h3>
          {p.description ? <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{p.description}</p> : null}
        </div>
        <Avatar name={p.authorName} src={p.authorAvatar} size="sm" />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <MapPin className="size-3" /> {[p.city, p.state, p.country].filter(Boolean).join(", ")}
          {p.distanceKm !== null ? ` · ${p.distanceKm} km` : ""}
        </span>
        {p.date ? (
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="size-3" /> {formatDate(p.date)}
          </span>
        ) : null}
        {p.startTime ? (
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" /> {p.startTime.slice(0, 5)}
          </span>
        ) : null}
        {p.format ? <span>{MATCH_FORMAT_LABELS[p.format as keyof typeof MATCH_FORMAT_LABELS] ?? p.format}</span> : null}
        {p.skillLevel ? <span>{humanize(p.skillLevel)}</span> : null}
        {p.playersNeeded ? (
          <span className="inline-flex items-center gap-1">
            <Users className="size-3" /> {p.playersNeeded} needed{pgArray(p.positionsNeeded).length ? ` (${pgArray(p.positionsNeeded).map(humanize).join(", ")})` : ""}
          </span>
        ) : null}
        {p.discipline ? <span>{humanize(p.discipline)} practice</span> : null}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          by {p.authorName}
          {p.teamName ? ` · ${p.teamName}` : ""} · {p.responseCount} {p.responseCount === 1 ? "response" : "responses"}
        </span>
        {user && !mine && p.status === "open" ? (
          <Dialog>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline">
                Respond
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Respond to “{p.title}”</DialogTitle>
              </DialogHeader>
              <Textarea placeholder="Say when you're available, your role, anything useful" value={message} onChange={(e) => setMessage(e.target.value)} />
              <Button
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api.post(`/discovery/posts/${p.id}/respond`, { message: message || undefined });
                    toast.success("Response sent — the author will be notified");
                    onChanged();
                  } catch (err) {
                    toast.error(errorMessage(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Send response
              </Button>
            </DialogContent>
          </Dialog>
        ) : mine ? (
          <Button asChild size="sm" variant="ghost">
            <Link href={`/discovery/${p.id}`}>Manage responses</Link>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

function NewPostDialog({ onCreated, initialOpen = false }: { onCreated: () => void; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loc, setLoc] = useState<LocationValue>(EMPTY_LOCATION);
  const [f, setF] = useState({ type: "find_game", title: "", description: "", date: "", startTime: "", format: "", skillLevel: "", playersNeeded: "", discipline: "", positions: [] as string[] });
  const set = (k: keyof typeof f, v: string | string[]) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> New post
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Post to Smart Play</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="What do you need?">
            <NativeSelect value={f.type} onChange={(e) => set("type", e.target.value)}>
              {DiscoveryPostType.options.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Title *" error={errors.title}>
            <Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Sunday morning T20 at Riverbend — need 3" />
          </Field>
          <Field label="Details" error={errors.description}>
            <Textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={3} />
          </Field>
          <LocationPicker value={loc} onChange={setLoc} errors={errors} />
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Date" error={errors.date}>
              <Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
            </Field>
            <Field label="Start time" error={errors.startTime}>
              <Input type="time" value={f.startTime} onChange={(e) => set("startTime", e.target.value)} />
            </Field>
            <Field label="Format">
              <NativeSelect value={f.format} onChange={(e) => set("format", e.target.value)}>
                <option value="">Any</option>
                {MatchFormat.options.map((m) => (
                  <option key={m} value={m}>
                    {MATCH_FORMAT_LABELS[m]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Skill level">
              <NativeSelect value={f.skillLevel} onChange={(e) => set("skillLevel", e.target.value)}>
                <option value="">Any</option>
                {SkillLevel.options.map((s) => (
                  <option key={s} value={s}>
                    {humanize(s)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          {f.type === "find_practice_partner" ? (
            <Field label="Discipline">
              <NativeSelect value={f.discipline} onChange={(e) => set("discipline", e.target.value)}>
                <option value="">Any</option>
                {PracticeDiscipline.options.map((d) => (
                  <option key={d} value={d}>
                    {humanize(d)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : (
            <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
              <Field label="Players needed" error={errors.playersNeeded}>
                <Input type="number" min={1} max={22} value={f.playersNeeded} onChange={(e) => set("playersNeeded", e.target.value)} />
              </Field>
              <Field label="Positions (optional)">
                <div className="flex flex-wrap gap-1.5 pt-1.5">
                  {PlayingRole.options.map((r) => {
                    const on = f.positions.includes(r);
                    return (
                      <button key={r} type="button" onClick={() => set("positions", on ? f.positions.filter((x) => x !== r) : [...f.positions, r])} className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}>
                        {humanize(r)}
                      </button>
                    );
                  })}
                </div>
              </Field>
            </div>
          )}
          <div className="flex justify-end">
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true);
                setErrors({});
                try {
                  await api.post("/discovery/posts", {
                    type: f.type,
                    title: f.title,
                    description: f.description || null,
                    country: loc.country,
                    state: loc.state,
                    city: loc.city ?? "",
                    date: f.date || null,
                    startTime: f.startTime || null,
                    format: f.format || null,
                    skillLevel: f.skillLevel || null,
                    playersNeeded: f.playersNeeded ? Number(f.playersNeeded) : null,
                    positionsNeeded: f.positions,
                    discipline: f.type === "find_practice_partner" && f.discipline ? f.discipline : null,
                  });
                  toast.success("Posted");
                  setOpen(false);
                  onCreated();
                } catch (err) {
                  if (err instanceof ApiError) setErrors(err.fieldErrors());
                  toast.error(errorMessage(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Publish post
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface Recommendation {
  id: string;
  score: number;
  reasons: string[];
  distanceKm: number | null;
  player?: { id: string; fullName: string; skillLevel: string | null; role: string | null; availability: string | null; city: string | null; reliability: number | null; rating: number; sharedMatches: number };
}

function Recommendations() {
  const [roles, setRoles] = useState<string[]>([]);
  const [skill, setSkill] = useState("");
  const [availability, setAvailability] = useState("");
  const { data, error, loading, refetch } = useApi<{ seeker: { skillLevel: string; availability: string; city: string | null }; results: Recommendation[] }>("/discovery/recommendations", { query: { roles: roles.join(",") || undefined, skillLevel: skill || undefined, availability: availability || undefined, limit: 20 }, deps: [roles.join(","), skill, availability] });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <NativeSelect value={skill} onChange={(e) => setSkill(e.target.value)} className="w-44">
          <option value="">My skill level</option>
          {SkillLevel.options.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={availability} onChange={(e) => setAvailability(e.target.value)} className="w-44">
          <option value="">My availability</option>
          {["weekdays", "weekends", "evenings", "flexible"].map((a) => (
            <option key={a} value={a}>
              {humanize(a)}
            </option>
          ))}
        </NativeSelect>
        <div className="flex flex-wrap gap-1.5">
          {PlayingRole.options.map((r) => {
            const on = roles.includes(r);
            return (
              <button key={r} onClick={() => setRoles(on ? roles.filter((x) => x !== r) : [...roles, r])} className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}>
                {humanize(r)}
              </button>
            );
          })}
        </div>
      </div>
      {loading && !data ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.results.length ? (
        <EmptyState icon={Sparkles} title="No candidates yet" description="Recommendations draw from searchable player profiles in your country." />
      ) : (
        <>
          <p className="mb-3 text-xs text-muted-foreground">
            Seeker context: {humanize(data.seeker.skillLevel)} · {humanize(data.seeker.availability)} · {data.seeker.city ?? "no city set"}. Scores are out of 100 and every point is explained.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {data.results.map((r) => (
              <Card key={r.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/players/${r.id}`} className="flex items-center gap-2 hover:text-primary">
                    <Avatar name={r.player?.fullName} size="sm" />
                    <div>
                      <div className="font-semibold">{r.player?.fullName ?? "Player"}</div>
                      <div className="text-xs text-muted-foreground">
                        {humanize(r.player?.role)} · {humanize(r.player?.skillLevel)} · {r.player?.city ?? "—"}
                      </div>
                    </div>
                  </Link>
                  <div className="text-right">
                    <div className="font-mono text-2xl font-bold text-primary">{Math.round(r.score)}</div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">match score</div>
                  </div>
                </div>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {r.reasons.map((reason, i) => (
                    <li key={i}>
                      <Badge variant="muted">{reason}</Badge>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}

interface BalanceResult {
  teams: { index: number; playerIds: string[]; totalRating: number; roles: Record<string, number>; players: ({ id: string; name: string; rating: number; role: string } | undefined)[] }[];
  ratingSpread: number;
  explanation: string[];
}

function BalanceTeams() {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<{ userId: string; name: string; role: string; rating: number }[]>([]);
  const [teamCount, setTeamCount] = useState(2);
  const [result, setResult] = useState<BalanceResult | null>(null);
  const [busy, setBusy] = useState(false);
  const search = useApi<{ userId: string; fullName: string; displayName: string; primaryRole: string; careerRating: number }[]>("/players", { query: { q: q || undefined, pageSize: 12 }, deps: [q], enabled: q.length >= 2 });

  return (
    <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Pick the players who turned up</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <Input placeholder="Search players by name (min 2 chars)" value={q} onChange={(e) => setQ(e.target.value)} />
          {q.length >= 2 && search.data?.length ? (
            <ul className="max-h-48 overflow-auto rounded-lg border border-border/70 text-sm scrollbar-thin">
              {search.data
                .filter((p) => !picked.some((x) => x.userId === p.userId))
                .map((p) => (
                  <li key={p.userId}>
                    <button className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-muted/40" onClick={() => setPicked([...picked, { userId: p.userId, name: p.displayName || p.fullName, role: p.primaryRole, rating: Number(p.careerRating) }])}>
                      <span>{p.displayName || p.fullName}</span>
                      <span className="text-xs text-muted-foreground">
                        {humanize(p.primaryRole)} · {Number(p.careerRating).toFixed(0)}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {picked.map((p) => (
              <button key={p.userId} onClick={() => setPicked(picked.filter((x) => x.userId !== p.userId))} className="rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs hover:border-destructive">
                {p.name} ×
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <NativeSelect value={String(teamCount)} onChange={(e) => setTeamCount(Number(e.target.value))} className="w-32">
              <option value="2">2 teams</option>
              <option value="3">3 teams</option>
              <option value="4">4 teams</option>
            </NativeSelect>
            <Button
              disabled={picked.length < 4}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await api.post<BalanceResult>("/discovery/balance-teams", { playerIds: picked.map((p) => p.userId), teamCount });
                  setResult(res.data);
                } catch (err) {
                  toast.error(errorMessage(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Scale className="size-4" /> Balance ({picked.length})
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Snake draft on career rating with role spreading — at least 4 players. Deterministic for the same order.</p>
        </CardContent>
      </Card>
      <div>
        {!result ? (
          <EmptyState icon={Scale} title="No split yet" description="Pick 4+ players and press Balance." />
        ) : (
          <>
            <div className={`grid gap-3 ${result.teams.length > 2 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
              {result.teams.map((t) => (
                <Card key={t.index} className="p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">Team {String.fromCharCode(65 + t.index)}</h3>
                    <span className="font-mono text-sm text-muted-foreground">Σ {t.totalRating.toFixed(0)}</span>
                  </div>
                  <ul className="mt-2 space-y-1 text-sm">
                    {t.players.map((p, i) => (
                      <li key={p?.id ?? i} className="flex justify-between">
                        <span>{p?.name ?? "—"}</span>
                        <span className="text-xs text-muted-foreground">
                          {humanize(p?.role)} · {p ? p.rating.toFixed(0) : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
            <div className="mt-3 text-xs text-muted-foreground">
              Rating spread between strongest and weakest side: <span className="font-mono">{result.ratingSpread.toFixed(1)}</span>
              <ul className="mt-1 list-disc pl-5">
                {result.explanation.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface Challenge {
  id: string;
  challengerTeamId: string;
  challengedTeamId: string;
  challengerName: string;
  challengedName: string;
  format: string;
  proposedAt: string;
  status: string;
  message: string | null;
  matchId: string | null;
  rematchOfMatchId: string | null;
  createdAt: string;
}

function Challenges() {
  const { user } = useAuth();
  const { data, error, loading, refetch } = useApi<Challenge[]>("/challenges", { deps: [user?.id] });
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (id: string, status: "accepted" | "declined" | "cancelled") => {
    setBusy(id);
    try {
      await api.post(`/challenges/${id}/decision`, { status });
      toast.success(status === "accepted" ? "Challenge accepted — a match has been scheduled" : `Challenge ${status}`);
      refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  if (loading && !data) return <ListSkeleton rows={3} />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState icon={Swords} title="No challenges yet" description="Open a team page to challenge another team; completed matches offer a rematch button." />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {data.map((c) => (
        <Card key={c.id} className="p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="font-semibold">
              {c.challengerName ?? "Team"} <span className="text-muted-foreground">challenges</span> {c.challengedName ?? "team"}
            </div>
            <Badge variant={c.status === "proposed" ? "warning" : c.status === "scheduled" ? "success" : "muted"}>{humanize(c.status)}</Badge>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {MATCH_FORMAT_LABELS[c.format as keyof typeof MATCH_FORMAT_LABELS] ?? c.format} · proposed for {formatDateTime(c.proposedAt)}
            {c.rematchOfMatchId ? " · rematch" : ""}
          </div>
          {c.message ? <p className="mt-2 text-sm">{c.message}</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {c.status === "proposed" ? (
              <>
                <Button size="sm" loading={busy === c.id} onClick={() => decide(c.id, "accepted")}>
                  Accept
                </Button>
                <Button size="sm" variant="outline" loading={busy === c.id} onClick={() => decide(c.id, "declined")}>
                  Decline
                </Button>
                <Button size="sm" variant="ghost" loading={busy === c.id} onClick={() => decide(c.id, "cancelled")}>
                  Cancel
                </Button>
              </>
            ) : null}
            {c.matchId ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/matches/${c.matchId}`}>View match</Link>
              </Button>
            ) : null}
          </div>
        </Card>
      ))}
    </div>
  );
}

export default function DiscoveryPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={5} />}>
      <DiscoveryInner />
    </Suspense>
  );
}

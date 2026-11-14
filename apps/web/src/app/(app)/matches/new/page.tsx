"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { CreateMatchInput, MATCH_FORMAT_LABELS, MatchFormat, SkillLevel } from "@smart-cricket/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ListSkeleton, Notice, PageHeader } from "@/components/shared/states";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { TeamCard } from "@/lib/types";
import { cn, humanize } from "@/lib/utils";

type FormValues = z.input<typeof CreateMatchInput>;

const PRESETS: Record<string, { overs: number | null; balls: number; players: number; maxOvers: number | null; innings: 1 | 2 }> = {
  t10: { overs: 10, balls: 6, players: 11, maxOvers: 2, innings: 1 },
  t20: { overs: 20, balls: 6, players: 11, maxOvers: 4, innings: 1 },
  odi: { overs: 50, balls: 6, players: 11, maxOvers: 10, innings: 1 },
  the_hundred: { overs: 20, balls: 5, players: 11, maxOvers: 4, innings: 1 },
  test: { overs: null, balls: 6, players: 11, maxOvers: null, innings: 2 },
};

interface FormatRow {
  id: string;
  name: string;
  tagline: string | null;
  oversPerInnings: number;
  ballsPerOver: number;
  playersPerSide: number;
  maxOversPerBowler: number | null;
  isDemo?: boolean;
}
interface VenueRow {
  id: string;
  name: string;
  city: string;
  country: string;
}

function toLocalInputValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function NewMatchInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const { user } = useAuth();
  const myTeams = useApi<TeamCard[]>(user ? "/teams" : null, { query: { mine: true, pageSize: 50 } });
  const [oppQuery, setOppQuery] = React.useState("");
  const dOpp = useDebounced(oppQuery, 300);
  const opponents = useApi<TeamCard[]>(dOpp.length >= 2 ? "/teams" : null, { query: { q: dOpp, pageSize: 8 } });
  const [opponent, setOpponent] = React.useState<TeamCard | null>(null);
  const formats = useApi<FormatRow[]>("/formats", { query: { pageSize: 50 } });
  const [venueQuery, setVenueQuery] = React.useState("");
  const dVenue = useDebounced(venueQuery, 300);
  const venues = useApi<VenueRow[]>(dVenue.length >= 2 ? "/venues" : null, { query: { q: dVenue, pageSize: 6 } });
  const [venue, setVenue] = React.useState<VenueRow | null>(null);

  const nextSaturday = React.useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
    d.setHours(10, 0, 0, 0);
    return d;
  }, []);

  const form = useForm<FormValues, unknown, CreateMatchInput>({
    resolver: zodResolver(CreateMatchInput),
    defaultValues: {
      title: "",
      teamAId: sp.get("teamA") ?? "",
      teamBId: "",
      format: "t20",
      oversPerInnings: 20,
      ballsPerOver: 6,
      playersPerSide: 11,
      inningsPerSide: 1,
      maxOversPerBowler: 4,
      freeHitOnNoBall: true,
      superOverOnTie: false,
      customFormatId: null,
      venueId: null,
      groundName: "",
      scheduledAt: nextSaturday.toISOString(),
      tournamentId: sp.get("tournament") ?? null,
      playingConditions: "",
      ballType: "leather_white",
      isPublic: true,
      lookingForPlayers: false,
      skillLevel: null,
    },
  });
  const format = form.watch("format");
  const customFormatId = form.watch("customFormatId");
  const selectedFormat = formats.data?.find((f) => f.id === customFormatId) ?? null;
  const teamAId = form.watch("teamAId");

  React.useEffect(() => {
    if (!myTeams.data?.length || teamAId) return;
    form.setValue("teamAId", myTeams.data[0]!.id);
  }, [myTeams.data, teamAId, form]);

  const applyPreset = (f: MatchFormat) => {
    form.setValue("format", f);
    if (f === "custom") return;
    const p = PRESETS[f];
    if (!p) return;
    form.setValue("customFormatId", null);
    form.setValue("oversPerInnings", p.overs);
    form.setValue("ballsPerOver", p.balls);
    form.setValue("playersPerSide", p.players);
    form.setValue("maxOversPerBowler", p.maxOvers);
    form.setValue("inningsPerSide", p.innings);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const res = await api.post<{ id: string }>("/matches", { ...values, title: values.title || undefined, groundName: values.groundName || null, playingConditions: values.playingConditions || null, venueId: venue?.id ?? null });
      toast.success("Match created");
      router.push(`/matches/${res.data.id}/setup?created=1`);
    } catch (err) {
      if (err instanceof ApiError) for (const [k, msg] of Object.entries(err.fieldErrors())) form.setError(k as keyof FormValues, { message: msg });
      toast.error(errorMessage(err, "Could not create match"));
    }
  });

  if (myTeams.loading && !myTeams.data) return <ListSkeleton rows={4} />;
  if (myTeams.data && myTeams.data.length === 0)
    return <EmptyState title="You need a team first" description="Matches are played between two teams. Create your team (or get added to one as captain or manager) to schedule a match." action={<Button asChild><Link href="/teams/new">Create a team</Link></Button>} />;

  const errs = form.formState.errors;

  return (
    <form onSubmit={onSubmit} className="mx-auto flex max-w-4xl flex-col gap-6" noValidate>
      <PageHeader eyebrow="Matches" title="Set up a match" description="Pick the teams, the format and when you play. You'll choose the playing XI and officials on the next screen, then score ball by ball." />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Teams</CardTitle>
          <CardDescription>You must manage the home team (owner, captain, vice-captain or manager).</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Your team (home)" required error={errs.teamAId?.message}>
            <NativeSelect {...form.register("teamAId")}>
              {myTeams.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Opposition" required error={errs.teamBId?.message} hint={opponent ? undefined : "Search any team on the platform"}>
            {opponent ? (
              <div className="flex h-10 items-center justify-between rounded-lg border border-primary/50 bg-primary/10 px-3 text-sm">
                <span className="truncate font-medium">{opponent.name}</span>
                <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => { setOpponent(null); form.setValue("teamBId", ""); }}>
                  Change
                </button>
              </div>
            ) : (
              <div className="relative">
                <Input value={oppQuery} onChange={(e) => setOppQuery(e.target.value)} placeholder="Type to search teams…" aria-invalid={Boolean(errs.teamBId)} />
                {opponents.data?.length ? (
                  <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-border bg-popover p-1 shadow-xl">
                    {opponents.data
                      .filter((t) => t.id !== teamAId)
                      .map((t) => (
                        <li key={t.id}>
                          <button type="button" className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => { setOpponent(t); form.setValue("teamBId", t.id, { shouldValidate: true }); setOppQuery(""); }}>
                            <span>
                              {t.name}
                              {t.isDemo ? <Badge variant="demo" className="ml-2">Demo</Badge> : null}
                            </span>
                            <span className="text-xs text-muted-foreground">{[t.city, t.country].filter(Boolean).join(", ")}</span>
                          </button>
                        </li>
                      ))}
                  </ul>
                ) : null}
              </div>
            )}
          </Field>
          <Field label="Match title" hint="Optional — e.g. “Sunday friendly” or “Semi-final 1”" className="md:col-span-2">
            <Input {...form.register("title")} maxLength={120} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Format & rules</CardTitle>
          <CardDescription>Choose a standard format or one of your saved SMART FORMATS. The scoring engine enforces these rules ball by ball.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {MatchFormat.options.map((f) => (
              <button key={f} type="button" onClick={() => applyPreset(f)} className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors", format === f ? "border-primary/60 bg-primary/15" : "border-border text-muted-foreground hover:bg-accent/60")} aria-pressed={format === f}>
                {MATCH_FORMAT_LABELS[f]}
              </button>
            ))}
          </div>
          {format === "custom" ? (
            <Field label="SMART FORMAT" hint="Saved formats bring their own overs, balls per over, players and modifiers" error={errs.customFormatId?.message}>
              <NativeSelect value={customFormatId ?? ""} onChange={(e) => { const f = formats.data?.find((x) => x.id === e.target.value) ?? null; form.setValue("customFormatId", f?.id ?? null); if (f) { form.setValue("oversPerInnings", f.oversPerInnings); form.setValue("ballsPerOver", f.ballsPerOver); form.setValue("playersPerSide", f.playersPerSide); form.setValue("maxOversPerBowler", f.maxOversPerBowler); } }}>
                <option value="">Choose a format…</option>
                {formats.data?.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} — {f.oversPerInnings} ov × {f.ballsPerOver} balls, {f.playersPerSide} a side{f.isDemo ? " (demo)" : ""}
                  </option>
                ))}
              </NativeSelect>
              {selectedFormat?.tagline ? <p className="mt-1 text-xs text-muted-foreground">{selectedFormat.tagline}</p> : null}
              <p className="mt-1 text-xs">
                <Link href="/formats" className="text-primary hover:underline">
                  Design a new SMART FORMAT
                </Link>
              </p>
            </Field>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Overs per innings" error={errs.oversPerInnings?.message} hint={format === "test" ? "Unlimited for multi-day" : undefined}>
              <Input type="number" min={1} max={200} disabled={format === "test" || Boolean(customFormatId)} {...form.register("oversPerInnings", { setValueAs: (v) => (v === "" || v === null ? null : Number(v)) })} />
            </Field>
            <Field label="Balls per over" error={errs.ballsPerOver?.message}>
              <Input type="number" min={4} max={10} disabled={Boolean(customFormatId)} {...form.register("ballsPerOver", { valueAsNumber: true })} />
            </Field>
            <Field label="Players per side" error={errs.playersPerSide?.message}>
              <Input type="number" min={2} max={15} disabled={Boolean(customFormatId)} {...form.register("playersPerSide", { valueAsNumber: true })} />
            </Field>
            <Field label="Max overs per bowler" error={errs.maxOversPerBowler?.message} hint="Blank = no limit">
              <Input type="number" min={1} max={200} disabled={Boolean(customFormatId)} {...form.register("maxOversPerBowler", { setValueAs: (v) => (v === "" || v === null || Number.isNaN(Number(v)) ? null : Number(v)) })} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
              <span>Free hit after no-ball</span>
              <Switch checked={form.watch("freeHitOnNoBall") ?? true} onCheckedChange={(v) => form.setValue("freeHitOnNoBall", v)} />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
              <span>Super over if tied</span>
              <Switch checked={form.watch("superOverOnTie") ?? false} onCheckedChange={(v) => form.setValue("superOverOnTie", v)} />
            </label>
            <Field label="Innings per side">
              <NativeSelect value={String(form.watch("inningsPerSide") ?? 1)} onChange={(e) => form.setValue("inningsPerSide", Number(e.target.value) as 1 | 2)}>
                <option value="1">One innings</option>
                <option value="2">Two innings (multi-day)</option>
              </NativeSelect>
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">When & where</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Date & time" required error={errs.scheduledAt?.message}>
            <Input type="datetime-local" defaultValue={toLocalInputValue(nextSaturday)} onChange={(e) => { const d = new Date(e.target.value); if (!Number.isNaN(d.getTime())) form.setValue("scheduledAt", d.toISOString(), { shouldValidate: true }); }} />
          </Field>
          <Field label="Ball type">
            <NativeSelect {...form.register("ballType")}>
              {["leather_white", "leather_red", "leather_pink", "tennis", "tape", "other"].map((b) => (
                <option key={b} value={b}>
                  {humanize(b)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Venue" hint={venue ? `${venue.city}, ${venue.country}` : "Search listed venues (optional)"}>
            {venue ? (
              <div className="flex h-10 items-center justify-between rounded-lg border border-primary/50 bg-primary/10 px-3 text-sm">
                <span className="truncate font-medium">{venue.name}</span>
                <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setVenue(null)}>
                  Clear
                </button>
              </div>
            ) : (
              <div className="relative">
                <Input value={venueQuery} onChange={(e) => setVenueQuery(e.target.value)} placeholder="Search venues…" />
                {venues.data?.length ? (
                  <ul className="absolute z-20 mt-1 w-full rounded-lg border border-border bg-popover p-1 shadow-xl">
                    {venues.data.map((v) => (
                      <li key={v.id}>
                        <button type="button" className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => { setVenue(v); setVenueQuery(""); }}>
                          <span>{v.name}</span>
                          <span className="text-xs text-muted-foreground">{v.city}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
          </Field>
          <Field label="Ground name" hint="If the ground isn't a listed venue">
            <Input {...form.register("groundName")} placeholder="e.g. Rundle Park Oval" />
          </Field>
          <Field label="Playing conditions / notes" className="md:col-span-2">
            <Textarea rows={2} {...form.register("playingConditions")} placeholder="Boundary sizes, local rules, what to bring…" />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Visibility</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
            <span>
              <span className="block font-medium">Public match</span>
              <span className="block text-xs text-muted-foreground">Anyone can follow the live score</span>
            </span>
            <Switch checked={form.watch("isPublic") ?? true} onCheckedChange={(v) => form.setValue("isPublic", v)} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
            <span>
              <span className="block font-medium">Looking for players</span>
              <span className="block text-xs text-muted-foreground">List in SMART PLAY discovery</span>
            </span>
            <Switch checked={form.watch("lookingForPlayers") ?? false} onCheckedChange={(v) => form.setValue("lookingForPlayers", v)} />
          </label>
          <Field label="Skill level">
            <NativeSelect {...form.register("skillLevel", { setValueAs: (v) => (v === "" ? null : v) })}>
              <option value="">Any</option>
              {SkillLevel.options.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </CardContent>
      </Card>

      <Notice tone="info">Active members of both teams are pre-selected as the playing side (up to the players-per-side). Adjust the XI, captain and wicketkeeper on the match page before the toss.</Notice>

      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
          Create match
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export default function NewMatchPage() {
  return (
    <React.Suspense fallback={<ListSkeleton rows={4} />}>
      <NewMatchInner />
    </React.Suspense>
  );
}

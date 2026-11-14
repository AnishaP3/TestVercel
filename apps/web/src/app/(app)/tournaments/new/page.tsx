"use client";

import { CompetitionLevel, MATCH_FORMAT_LABELS, MatchFormat, TournamentType } from "@smart-cricket/types";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { EMPTY_LOCATION, LocationPicker, type LocationValue } from "@/components/forms/location-picker";
import { ListSkeleton, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { humanize } from "@/lib/utils";

interface FormatRow {
  id: string;
  name: string;
  tagline: string | null;
  oversPerInnings: number;
  ballsPerOver: number;
  playersPerSide: number;
}

export default function NewTournamentPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <NewTournamentInner />
    </Suspense>
  );
}

function NewTournamentInner() {
  const router = useRouter();
  const { user, loading } = useAuth();
  // "Create tournament from a SMART FORMAT": /tournaments/new?formatId=… locks the format to the saved custom format;
  // fixture matches then inherit its overs/balls/players/modifiers (see POST /tournaments/:id/fixtures/:fixtureId/match).
  const formatId = useSearchParams().get("formatId");
  const smartFormat = useApi<FormatRow>(formatId ? `/formats/${formatId}` : null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loc, setLoc] = useState<LocationValue>(EMPTY_LOCATION);
  const [f, setF] = useState({
    name: "",
    description: "",
    format: "t20",
    oversPerInnings: "20",
    type: "round_robin",
    startDate: "",
    endDate: "",
    maxTeams: "8",
    groupCount: "1",
    advancingPerGroup: "2",
    competitionLevel: "club",
    rules: "",
    prizeInfo: "",
    registrationFee: "",
    currency: "USD",
    isPublic: true,
    registrationOpen: true,
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  if (!loading && !user) {
    router.replace("/auth/login?next=/tournaments/new");
    return null;
  }

  return (
    <>
      <PageHeader back={{ href: "/tournaments", label: "Tournaments" }} title="Create a tournament" description="You'll be the organiser: approve registrations, generate fixtures, assign officials and give awards." />
      <Card className="max-w-3xl">
        <CardContent className="grid gap-4 p-5">
          <Field label="Name *" error={errors.name}>
            <Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Riverside Summer T20 Cup" />
          </Field>
          <Field label="Description" error={errors.description}>
            <Textarea value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="Who it's for, how it runs, what's at stake" />
          </Field>
          <LocationPicker value={loc} onChange={setLoc} errors={errors} />
          {smartFormat.data ? (
            <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
              <div className="font-medium">SMART FORMAT: {smartFormat.data.name}</div>
              <div className="text-xs text-muted-foreground">
                {smartFormat.data.oversPerInnings} overs · {smartFormat.data.ballsPerOver} balls/over · {smartFormat.data.playersPerSide} a side. Every fixture match will be created with these rules.{" "}
                <button type="button" className="underline" onClick={() => router.replace("/tournaments/new")}>
                  Use a standard format instead
                </button>
              </div>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Format" error={errors.format}>
              <NativeSelect value={smartFormat.data ? "custom" : f.format} disabled={Boolean(smartFormat.data)} onChange={(e) => set("format", e.target.value)}>
                {MatchFormat.options.map((o) => (
                  <option key={o} value={o}>
                    {MATCH_FORMAT_LABELS[o]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Overs per innings" error={errors.oversPerInnings}>
              <Input type="number" min={1} max={200} value={smartFormat.data ? String(smartFormat.data.oversPerInnings) : f.oversPerInnings} onChange={(e) => set("oversPerInnings", e.target.value)} disabled={f.format === "test" || Boolean(smartFormat.data)} />
            </Field>
            <Field label="Competition type" error={errors.type}>
              <NativeSelect value={f.type} onChange={(e) => set("type", e.target.value)}>
                {TournamentType.options.map((o) => (
                  <option key={o} value={o}>
                    {humanize(o)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Start date *" error={errors.startDate}>
              <Input type="date" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} />
            </Field>
            <Field label="End date *" error={errors.endDate}>
              <Input type="date" value={f.endDate} onChange={(e) => set("endDate", e.target.value)} />
            </Field>
            <Field label="Max teams" error={errors.maxTeams}>
              <Input type="number" min={2} max={128} value={f.maxTeams} onChange={(e) => set("maxTeams", e.target.value)} />
            </Field>
            <Field label="Level" error={errors.competitionLevel}>
              <NativeSelect value={f.competitionLevel} onChange={(e) => set("competitionLevel", e.target.value)}>
                {CompetitionLevel.options.map((o) => (
                  <option key={o} value={o}>
                    {humanize(o)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          {f.type === "group_stage" || f.type === "league_playoffs" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Groups" error={errors.groupCount}>
                <Input type="number" min={1} max={16} value={f.groupCount} onChange={(e) => set("groupCount", e.target.value)} />
              </Field>
              <Field label="Teams advancing per group" error={errors.advancingPerGroup}>
                <Input type="number" min={1} max={8} value={f.advancingPerGroup} onChange={(e) => set("advancingPerGroup", e.target.value)} />
              </Field>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Registration fee (optional)" hint="Collected in test mode only until a payment provider is configured." error={errors.registrationFee}>
              <div className="flex gap-2">
                <Input type="number" min={0} step="0.01" value={f.registrationFee} onChange={(e) => set("registrationFee", e.target.value)} placeholder="0.00" />
                <Input className="w-24" value={f.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} maxLength={3} />
              </div>
            </Field>
            <Field label="Prizes" error={errors.prizeInfo}>
              <Input value={f.prizeInfo} onChange={(e) => set("prizeInfo", e.target.value)} placeholder="Trophy, medals, player of the tournament" />
            </Field>
          </div>
          <Field label="Playing rules" error={errors.rules}>
            <Textarea value={f.rules} onChange={(e) => set("rules", e.target.value)} placeholder="Points, tie-breakers, over limits, bowling restrictions…" />
          </Field>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={f.isPublic} onChange={(e) => set("isPublic", e.target.checked)} className="accent-[var(--primary)]" /> Public
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={f.registrationOpen} onChange={(e) => set("registrationOpen", e.target.checked)} className="accent-[var(--primary)]" /> Registration open
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => router.back()}>
              Cancel
            </Button>
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true);
                setErrors({});
                try {
                  const body = {
                    name: f.name,
                    description: f.description || null,
                    country: loc.country,
                    state: loc.state,
                    city: loc.city,
                    format: smartFormat.data ? "custom" : f.format,
                    oversPerInnings: smartFormat.data ? smartFormat.data.oversPerInnings : f.format === "test" ? null : Number(f.oversPerInnings),
                    customFormatId: smartFormat.data?.id ?? null,
                    type: f.type,
                    startDate: f.startDate,
                    endDate: f.endDate,
                    maxTeams: Number(f.maxTeams),
                    groupCount: Number(f.groupCount),
                    advancingPerGroup: Number(f.advancingPerGroup),
                    competitionLevel: f.competitionLevel,
                    rules: f.rules || null,
                    prizeInfo: f.prizeInfo || null,
                    registrationFee: f.registrationFee ? { amountMinor: Math.round(Number(f.registrationFee) * 100), currency: f.currency } : null,
                    isPublic: f.isPublic,
                    registrationOpen: f.registrationOpen,
                  };
                  const res = await api.post<{ id: string }>("/tournaments", body);
                  toast.success("Tournament created");
                  router.push(`/tournaments/${res.data.id}`);
                } catch (err) {
                  if (err instanceof ApiError) setErrors(err.fieldErrors());
                  toast.error(errorMessage(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Create tournament
            </Button>
          </div>
        </CardContent>
      </Card>
    </>
  );
}

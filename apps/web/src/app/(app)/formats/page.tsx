"use client";

import { GroundType, SkillLevel } from "@smart-cricket/types";
import { Bot, Dices, Library, RefreshCw, Save, Sparkles, Star, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { humanize } from "@/lib/utils";

interface Rule {
  id: string;
  category: string;
  title: string;
  description: string;
}
interface Generated {
  name: string;
  tagline: string;
  description: string;
  explanation: string[];
  playersPerSide: number;
  oversPerInnings: number;
  ballsPerOver: number;
  maxOversPerBowler: number | null;
  estimatedMinutes: number;
  ruleIds: string[];
  rules: Rule[];
  modifiers: Record<string, unknown>;
  input: GenInput;
  seed: number;
  aiGenerated: boolean;
  aiAvailable: boolean;
}
interface GenInput {
  players: number;
  timeMinutes: number;
  groundType: string;
  skillLevel: string;
  overs?: number | null;
  intensity: string;
  variation: string;
  seed?: number;
}
export interface SavedFormat {
  id: string;
  creatorId: string;
  creatorName: string;
  name: string;
  tagline: string | null;
  description: string;
  playersPerSide: number;
  oversPerInnings: number;
  ballsPerOver: number;
  maxOversPerBowler: number | null;
  ruleIds: string[];
  isPublic: boolean;
  timesPlayed: number;
  matchesUsing: number;
  ratingAvg: number | string | null;
  ratingCount: number;
  aiGeneratedCopy: boolean;
  createdAt: string;
}

export default function FormatsPage() {
  return (
    <>
      <PageHeader eyebrow="Smart Formats" title="Design a cricket format for the people and time you actually have" description="Tell us how many players, how long you've got, the ground and the skill level. The rule-based generator builds a balanced, conflict-free format every time — the optional AI only writes the name and blurb." />
      <Tabs defaultValue="generate">
        <TabsList>
          <TabsTrigger value="generate">
            <Wand2 className="mr-1.5 size-4" /> Generator
          </TabsTrigger>
          <TabsTrigger value="library">
            <Library className="mr-1.5 size-4" /> Format library
          </TabsTrigger>
        </TabsList>
        <TabsContent value="generate">
          <Generator />
        </TabsContent>
        <TabsContent value="library">
          <LibraryList />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Generator() {
  const router = useRouter();
  const { user } = useAuth();
  const [input, setInput] = useState<GenInput>({ players: 14, timeMinutes: 120, groundType: "turf", skillLevel: "club", overs: null, intensity: "balanced", variation: "light" });
  const [result, setResult] = useState<Generated | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const presets = useApi<{ rules: Rule[]; presets: Record<string, { name: string; tagline: string; description: string; playersPerSide: number; oversPerInnings: number; ruleIds: string[] }> }>("/formats/rules");
  const setI = <K extends keyof GenInput>(k: K, v: GenInput[K]) => setInput((p) => ({ ...p, [k]: v }));

  const generate = async (previousSeed?: number) => {
    setBusy(true);
    try {
      const res = await api.post<Generated>("/formats/generate", { input: { ...input, overs: input.overs || null }, previousSeed }, { token: null });
      setResult(res.data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!result) return;
    if (!user) return router.push("/auth/login?next=/formats");
    setSaving(true);
    try {
      const res = await api.post<{ id: string }>("/formats", {
        name: result.name,
        tagline: result.tagline,
        description: result.description,
        playersPerSide: result.playersPerSide,
        oversPerInnings: result.oversPerInnings,
        ballsPerOver: result.ballsPerOver,
        maxOversPerBowler: result.maxOversPerBowler,
        ruleIds: result.ruleIds,
        modifiers: result.modifiers,
        generatorInput: result.input,
        isPublic: true,
      });
      toast.success("Saved to your format library");
      router.push(`/formats/${res.data.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Your constraints</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Players available" hint="Total, both sides">
              <Input type="number" min={4} max={30} value={input.players} onChange={(e) => setI("players", Number(e.target.value))} />
            </Field>
            <Field label="Time (minutes)">
              <Input type="number" min={20} max={600} step={10} value={input.timeMinutes} onChange={(e) => setI("timeMinutes", Number(e.target.value))} />
            </Field>
          </div>
          <Field label="Ground">
            <NativeSelect value={input.groundType} onChange={(e) => setI("groundType", e.target.value)}>
              {GroundType.options.map((g) => (
                <option key={g} value={g}>
                  {humanize(g)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Skill level">
            <NativeSelect value={input.skillLevel} onChange={(e) => setI("skillLevel", e.target.value)}>
              {SkillLevel.options.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Intensity">
              <NativeSelect value={input.intensity} onChange={(e) => setI("intensity", e.target.value)}>
                <option value="relaxed">Relaxed</option>
                <option value="balanced">Balanced</option>
                <option value="intense">Intense</option>
              </NativeSelect>
            </Field>
            <Field label="Rule variation">
              <NativeSelect value={input.variation} onChange={(e) => setI("variation", e.target.value)}>
                <option value="classic">Classic (standard laws)</option>
                <option value="light">Light twists</option>
                <option value="wild">Wild</option>
              </NativeSelect>
            </Field>
          </div>
          <Field label="Overs per innings (optional)" hint="Leave blank to derive from time and players">
            <Input type="number" min={1} max={50} value={input.overs ?? ""} onChange={(e) => setI("overs", e.target.value ? Number(e.target.value) : null)} placeholder="Auto" />
          </Field>
          <Button className="mt-1" loading={busy} onClick={() => generate()}>
            <Sparkles className="size-4" /> Generate format
          </Button>
          {presets.data ? (
            <div className="mt-2 border-t border-border/60 pt-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Presets</div>
              <div className="grid gap-2">
                {Object.entries(presets.data.presets).map(([key, p]) => (
                  <button
                    key={key}
                    className="rounded-lg border border-border/70 p-3 text-left text-sm transition-colors hover:border-primary/40"
                    onClick={() =>
                      setResult({
                        name: p.name,
                        tagline: p.tagline,
                        description: p.description,
                        explanation: [],
                        playersPerSide: p.playersPerSide,
                        oversPerInnings: p.oversPerInnings,
                        ballsPerOver: 6,
                        maxOversPerBowler: null,
                        estimatedMinutes: Math.round(p.oversPerInnings * 2 * 4.5),
                        ruleIds: p.ruleIds,
                        rules: (presets.data?.rules ?? []).filter((r) => p.ruleIds.includes(r.id)),
                        modifiers: {},
                        input,
                        seed: 0,
                        aiGenerated: false,
                        aiAvailable: false,
                      })
                    }
                  >
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.tagline}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div>
        {!result ? (
          <EmptyState icon={Dices} title="No format yet" description="Set your constraints and hit Generate. Every result is deterministic — regenerate for a different balanced option." />
        ) : (
          <Card className="overflow-hidden">
            <div className="bg-gradient-to-br from-primary/15 via-transparent to-gold/10 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-primary">{result.aiGenerated ? "Name & copy written by AI" : "Rule-based generator"}</div>
                  <h2 className="mt-1 font-display text-3xl font-bold tracking-tight">{result.name}</h2>
                  <p className="text-muted-foreground">{result.tagline}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" loading={busy} onClick={() => generate(result.seed)}>
                    <RefreshCw className="size-4" /> Regenerate
                  </Button>
                  <Button size="sm" loading={saving} onClick={save}>
                    <Save className="size-4" /> Save format
                  </Button>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ["Players / side", result.playersPerSide],
                  ["Overs / innings", result.oversPerInnings],
                  ["Balls / over", result.ballsPerOver],
                  ["Max overs / bowler", result.maxOversPerBowler ?? "No limit"],
                  ["Est. duration", `${result.estimatedMinutes} min`],
                ].map(([k, v]) => (
                  <div key={String(k)} className="rounded-lg bg-background/60 p-3">
                    <div className="font-mono text-xl font-bold tabular">{v}</div>
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{k}</div>
                  </div>
                ))}
              </div>
            </div>
            <CardContent className="grid gap-5 p-6">
              <p className="text-sm leading-relaxed">{result.description}</p>
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rules in this format</div>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {result.rules.map((r) => (
                    <li key={r.id} className="rounded-lg border border-border/70 p-3">
                      <div className="flex items-center gap-2">
                        <Badge variant="muted">{humanize(r.category)}</Badge>
                        <span className="text-sm font-semibold">{r.title}</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{r.description}</p>
                    </li>
                  ))}
                </ul>
              </div>
              {result.explanation.length ? (
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Why these choices</div>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {result.explanation.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Bot className="size-3.5" />
                {result.aiAvailable ? (result.aiGenerated ? "Copy was AI-written; the rules themselves are always chosen by the deterministic engine." : "AI copywriting was unavailable for this result; a deterministic name was used.") : "AI copywriting is not configured (OPENAI_API_KEY unset) — names are deterministic. Rules are never AI-generated."}
                {result.seed ? <span className="ml-auto font-mono">seed {result.seed}</span> : null}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function LibraryList() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("popular");
  const [mine, setMine] = useState(false);
  const dq = useDebounced(q, 350);
  const { data, error, loading, refetch } = useApi<SavedFormat[]>("/formats", { query: { q: dq || undefined, sort, mine: mine || undefined, pageSize: 30 }, deps: [user?.id] });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input placeholder="Search formats" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <NativeSelect value={sort} onChange={(e) => setSort(e.target.value)} className="w-40">
          <option value="popular">Most played</option>
          <option value="rating">Top rated</option>
          <option value="recent">Newest</option>
        </NativeSelect>
        {user ? (
          <label className="flex h-10 items-center gap-2 rounded-lg border border-input px-3 text-sm">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="accent-[var(--primary)]" /> Mine
          </label>
        ) : null}
      </div>
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Library} title="No saved formats" description="Generate a format and save it to start the library." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((f) => (
            <Link key={f.id} href={`/formats/${f.id}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{f.name}</h3>
                  {f.ratingCount ? (
                    <span className="inline-flex items-center gap-1 text-xs text-gold">
                      <Star className="size-3.5 fill-current" /> {Number(f.ratingAvg).toFixed(1)} ({f.ratingCount})
                    </span>
                  ) : null}
                </div>
                {f.tagline ? <p className="text-sm text-muted-foreground">{f.tagline}</p> : null}
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <Badge variant="muted">{f.playersPerSide}-a-side</Badge>
                  <Badge variant="muted">{f.oversPerInnings} overs</Badge>
                  {f.ballsPerOver !== 6 ? <Badge variant="muted">{f.ballsPerOver}-ball overs</Badge> : null}
                  <Badge variant="muted">{f.ruleIds.length} rules</Badge>
                </div>
                <div className="mt-3 text-xs text-muted-foreground">
                  by {f.creatorName} · used in {f.matchesUsing} {f.matchesUsing === 1 ? "match" : "matches"}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

"use client";

import { CompetitionLevel, MATCH_FORMAT_LABELS, MatchFormat, SponsorshipCategory } from "@smart-cricket/types";
import { BadgeDollarSign, Bookmark, Handshake, MapPin, Plus, Trophy, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, VerificationBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { formatMoney, humanize, pgArray } from "@/lib/utils";

export interface Opportunity {
  id: string;
  ownerId: string;
  ownerName?: string;
  category: string;
  entityId: string | null;
  title: string;
  description: string;
  country: string;
  city: string | null;
  format: string | null;
  competitionLevel: string | null;
  expectedAudience: number | null;
  durationMonths: number | null;
  minBudgetMinor: number | null;
  maxBudgetMinor: number | null;
  currency: string;
  packages: { name: string; tier: string; price: number; slots: number; benefits: string[] }[];
  mediaUrls: string[];
  isOpen: boolean;
  proposalCount?: number;
  isSaved?: boolean;
  isDemo?: boolean;
  createdAt: string;
}

export default function SponsorshipPage() {
  const { user, hasRole } = useAuth();
  return (
    <>
      <PageHeader
        eyebrow="Smart Sponsors"
        title="Sponsorship"
        description="Teams, tournaments, academies and athletes publish opportunities with packages; sponsors send proposals and negotiate in-platform. Athlete rankings use verified performance points only."
        actions={
          user ? (
            <div className="flex gap-2">
              <Button asChild variant="outline">
                <Link href="/sponsorship/proposals">Proposals</Link>
              </Button>
              {hasRole("sponsor") ? (
                <Button asChild variant="outline">
                  <Link href="/sponsorship/profile">Sponsor profile</Link>
                </Button>
              ) : null}
              <NewOpportunityDialog />
            </div>
          ) : null
        }
      />
      <Tabs defaultValue="opportunities">
        <TabsList>
          <TabsTrigger value="opportunities">
            <Handshake className="mr-1.5 size-4" /> Opportunities
          </TabsTrigger>
          {user && (hasRole("sponsor") || hasRole("administrator")) ? (
            <TabsTrigger value="athletes">
              <Trophy className="mr-1.5 size-4" /> Athlete discovery
            </TabsTrigger>
          ) : null}
        </TabsList>
        <TabsContent value="opportunities">
          <Opportunities />
        </TabsContent>
        <TabsContent value="athletes">
          <Athletes />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Opportunities() {
  const { user, hasRole } = useAuth();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const [flag, setFlag] = useState<"" | "mine" | "saved">("");
  const dq = useDebounced(q, 350);
  const { data, error, loading, refetch } = useApi<Opportunity[]>("/sponsorship/opportunities", { query: { q: dq || undefined, category: category || undefined, maxBudgetMinor: maxBudget ? Number(maxBudget) * 100 : undefined, mine: flag === "mine" || undefined, saved: flag === "saved" || undefined, pageSize: 30 }, deps: [user?.id] });
  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-4">
        <Input placeholder="Search opportunities" value={q} onChange={(e) => setQ(e.target.value)} />
        <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {SponsorshipCategory.options.map((c) => (
            <option key={c} value={c}>
              {humanize(c)}
            </option>
          ))}
        </NativeSelect>
        <Input type="number" min={0} placeholder="Max budget" value={maxBudget} onChange={(e) => setMaxBudget(e.target.value)} />
        {user ? (
          <NativeSelect value={flag} onChange={(e) => setFlag(e.target.value as typeof flag)}>
            <option value="">All open</option>
            <option value="mine">Mine</option>
            {hasRole("sponsor") ? <option value="saved">Saved</option> : null}
          </NativeSelect>
        ) : null}
      </div>
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Handshake} title="No opportunities" description="Publish one for your team, tournament or academy." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((o) => (
            <Link key={o.id} href={`/sponsorship/opportunities/${o.id}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary">{humanize(o.category)}</Badge>
                      <DemoBadge isDemo={o.isDemo ?? /\(Demo\)/.test(o.title)} />
                      {!o.isOpen ? <Badge variant="muted">Closed</Badge> : null}
                      {o.isSaved ? <Bookmark className="size-3.5 fill-current text-gold" /> : null}
                    </div>
                    <h3 className="mt-1.5 font-semibold">{o.title}</h3>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{o.description}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3" /> {[o.city, o.country].filter(Boolean).join(", ")}
                  </span>
                  {o.minBudgetMinor || o.maxBudgetMinor ? (
                    <span className="inline-flex items-center gap-1 font-mono text-primary">
                      <BadgeDollarSign className="size-3" /> {o.minBudgetMinor ? formatMoney(o.minBudgetMinor, o.currency) : ""}
                      {o.minBudgetMinor && o.maxBudgetMinor ? " – " : ""}
                      {o.maxBudgetMinor ? formatMoney(o.maxBudgetMinor, o.currency) : ""}
                    </span>
                  ) : null}
                  {o.expectedAudience ? (
                    <span className="inline-flex items-center gap-1">
                      <Users className="size-3" /> ~{o.expectedAudience.toLocaleString()} audience
                    </span>
                  ) : null}
                  {o.durationMonths ? <span>{o.durationMonths} months</span> : null}
                  {o.format ? <span>{MATCH_FORMAT_LABELS[o.format as keyof typeof MATCH_FORMAT_LABELS] ?? o.format}</span> : null}
                  <span className="ml-auto">{o.packages.length} packages</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

interface Athlete {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  city: string | null;
  country: string | null;
  isDemo: boolean;
  primaryRole: string | null;
  skillLevel: string | null;
  sponsorshipInterests: string[] | string | null;
  highlightVideoUrls: string[] | null;
  careerRating: number | string;
  matches: number;
  runs: number;
  wickets: number;
  performancePoints: number | string;
  verifiedPoints: number | string;
  followers: number;
}

function Athletes() {
  const [country, setCountry] = useState("");
  const [minMatches, setMinMatches] = useState("1");
  const dCountry = useDebounced(country, 350);
  const { data, error, loading, refetch } = useApi<Athlete[]>("/sponsorship/athletes", { query: { country: dCountry || undefined, minMatches, limit: 40 }, deps: [dCountry, minMatches] });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input placeholder="Country" value={country} onChange={(e) => setCountry(e.target.value)} className="max-w-xs" />
        <NativeSelect value={minMatches} onChange={(e) => setMinMatches(e.target.value)} className="w-40">
          {[1, 3, 5, 10].map((n) => (
            <option key={n} value={n}>
              Min {n} matches
            </option>
          ))}
        </NativeSelect>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">Ranked by verified performance points (scorer- or organiser-verified matches only). Self-reported figures are excluded from the ranking.</p>
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Trophy} title="No athletes match" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.map((a, i) => (
            <Link key={a.id} href={`/players/${a.id}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-lg font-bold text-gold">#{i + 1}</span>
                  <Avatar name={a.fullName} src={a.avatarUrl} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold">{a.fullName}</span>
                      <DemoBadge isDemo={a.isDemo} />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {humanize(a.primaryRole)} · {humanize(a.skillLevel)} · {[a.city, a.country].filter(Boolean).join(", ")}
                    </div>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-4 gap-1 text-center text-xs">
                  {[
                    ["Verified pts", Math.round(Number(a.verifiedPoints))],
                    ["Matches", a.matches],
                    ["Runs", a.runs],
                    ["Wkts", a.wickets],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="rounded-md bg-muted/40 py-1.5">
                      <div className="font-mono text-sm font-semibold">{v}</div>
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{k}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                  <VerificationBadge level="scorer_verified" />
                  {pgArray(a.sponsorshipInterests).slice(0, 3).map((s) => (
                    <Badge key={s} variant="muted">
                      {s}
                    </Badge>
                  ))}
                  <span className="ml-auto text-muted-foreground">{a.followers} followers</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function NewOpportunityDialog() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [f, setF] = useState({ category: "team", title: "", description: "", country: "", city: "", format: "", competitionLevel: "", expectedAudience: "", durationMonths: "", minBudget: "", maxBudget: "", currency: "USD" });
  const [packages, setPackages] = useState<{ name: string; tier: string; price: string; slots: string; benefits: string }[]>([{ name: "Title sponsor", tier: "title", price: "", slots: "1", benefits: "" }]);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> Publish opportunity
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-auto">
        <DialogHeader>
          <DialogTitle>Publish a sponsorship opportunity</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category">
              <NativeSelect value={f.category} onChange={(e) => set("category", e.target.value)}>
                {SponsorshipCategory.options.map((c) => (
                  <option key={c} value={c}>
                    {humanize(c)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Title *" error={errors.title}>
              <Input value={f.title} onChange={(e) => set("title", e.target.value)} />
            </Field>
          </div>
          <Field label="Description * (min 10 chars)" error={errors.description}>
            <Textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Country *" error={errors.country}>
              <Input value={f.country} onChange={(e) => set("country", e.target.value)} />
            </Field>
            <Field label="City">
              <Input value={f.city} onChange={(e) => set("city", e.target.value)} />
            </Field>
            <Field label="Format">
              <NativeSelect value={f.format} onChange={(e) => set("format", e.target.value)}>
                <option value="">—</option>
                {MatchFormat.options.map((m) => (
                  <option key={m} value={m}>
                    {MATCH_FORMAT_LABELS[m]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Level">
              <NativeSelect value={f.competitionLevel} onChange={(e) => set("competitionLevel", e.target.value)}>
                <option value="">—</option>
                {CompetitionLevel.options.map((c) => (
                  <option key={c} value={c}>
                    {humanize(c)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <Field label="Audience">
              <Input type="number" min={0} value={f.expectedAudience} onChange={(e) => set("expectedAudience", e.target.value)} />
            </Field>
            <Field label="Months">
              <Input type="number" min={1} value={f.durationMonths} onChange={(e) => set("durationMonths", e.target.value)} />
            </Field>
            <Field label="Min budget">
              <Input type="number" min={0} value={f.minBudget} onChange={(e) => set("minBudget", e.target.value)} />
            </Field>
            <Field label="Max budget">
              <Input type="number" min={0} value={f.maxBudget} onChange={(e) => set("maxBudget", e.target.value)} />
            </Field>
            <Field label="Currency">
              <Input value={f.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
            </Field>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Packages
              <Button size="sm" variant="ghost" onClick={() => setPackages([...packages, { name: "", tier: "custom", price: "", slots: "1", benefits: "" }])}>
                + Add
              </Button>
            </div>
            <div className="grid gap-2">
              {packages.map((p, i) => (
                <div key={i} className="grid gap-2 rounded-lg border border-border/70 p-2 sm:grid-cols-[1fr_120px_100px_70px]">
                  <Input placeholder="Package name" value={p.name} onChange={(e) => setPackages(packages.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <NativeSelect value={p.tier} onChange={(e) => setPackages(packages.map((x, j) => (j === i ? { ...x, tier: e.target.value } : x)))}>
                    {["title", "gold", "silver", "bronze", "match", "award", "custom"].map((t) => (
                      <option key={t} value={t}>
                        {humanize(t)}
                      </option>
                    ))}
                  </NativeSelect>
                  <Input type="number" min={0} placeholder="Price" value={p.price} onChange={(e) => setPackages(packages.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
                  <Input type="number" min={1} placeholder="Slots" value={p.slots} onChange={(e) => setPackages(packages.map((x, j) => (j === i ? { ...x, slots: e.target.value } : x)))} />
                  <Input className="sm:col-span-4" placeholder="Benefits, comma-separated" value={p.benefits} onChange={(e) => setPackages(packages.map((x, j) => (j === i ? { ...x, benefits: e.target.value } : x)))} />
                </div>
              ))}
            </div>
          </div>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setErrors({});
              try {
                const money = (v: string) => (v ? { amountMinor: Math.round(Number(v) * 100), currency: f.currency } : null);
                await api.post("/sponsorship/opportunities", {
                  category: f.category,
                  title: f.title,
                  description: f.description,
                  country: f.country,
                  city: f.city || null,
                  format: f.format || null,
                  competitionLevel: f.competitionLevel || null,
                  expectedAudience: f.expectedAudience ? Number(f.expectedAudience) : null,
                  durationMonths: f.durationMonths ? Number(f.durationMonths) : null,
                  minBudget: money(f.minBudget),
                  maxBudget: money(f.maxBudget),
                  packages: packages
                    .filter((p) => p.name.trim() && p.price)
                    .map((p) => ({
                      name: p.name.trim(),
                      tier: p.tier,
                      price: { amountMinor: Math.round(Number(p.price) * 100), currency: f.currency },
                      slots: Number(p.slots) || 1,
                      benefits: p.benefits
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })),
                });
                toast.success("Opportunity published");
                setOpen(false);
                window.location.reload();
              } catch (err) {
                if (err instanceof ApiError) setErrors(err.fieldErrors());
                toast.error(errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            Publish
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

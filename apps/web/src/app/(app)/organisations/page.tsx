"use client";

import { PlayingRole } from "@smart-cricket/types";
import { Building2, GraduationCap, MapPin, Megaphone, Plus, Scale, Star } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared";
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
import { formatDate, formatMoney, humanize, pgArray } from "@/lib/utils";

interface Club {
  id: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  country: string;
  state: string | null;
  city: string | null;
  website: string | null;
  foundedYear: number | null;
  membershipFeeMinor: number | null;
  currency: string;
  isVerified: boolean;
  memberCount: number;
  teamCount: number;
}
interface Academy {
  id: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  country: string;
  state: string | null;
  city: string | null;
  disciplines: string[] | string;
  ageCategories: string[] | string;
  monthlyFeeMinor: number | null;
  currency: string;
  isVerified: boolean;
  programCount: number;
}
interface Official {
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  city: string | null;
  country: string | null;
  roles: string[] | string;
  certificationLevel: string | null;
  certificationBody: string | null;
  experienceYears: number;
  ratePerMatchMinor: number | null;
  currency: string;
  travelRadiusKm: number | null;
  availability: string;
  matchesOfficiated: number;
  ratingAvg: number | string | null;
  ratingCount: number;
  isVerified: boolean;
  acceptingAssignments: boolean;
  isDemo: boolean;
  assignments: number;
}
interface Recruitment {
  id: string;
  teamId: string;
  teamName: string;
  teamLogo: string | null;
  title: string;
  description: string | null;
  rolesNeeded: string[] | string;
  skillLevel: string | null;
  ageCategory: string | null;
  country: string | null;
  city: string | null;
  trialDate: string | null;
  status: string;
  applicationCount?: number;
  createdAt: string;
}

function OrganisationsInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const tab = sp.get("tab") ?? "clubs";
  return (
    <>
      <PageHeader title="Clubs, academies & officials" description="Associations and clubs that run teams, academies with programmes you can enrol in, certified umpires and scorers for hire, and team recruitment calls." />
      <Tabs value={tab} onValueChange={(v) => router.replace(`/organisations?tab=${v}`)}>
        <TabsList>
          <TabsTrigger value="clubs">
            <Building2 className="mr-1.5 size-4" /> Clubs
          </TabsTrigger>
          <TabsTrigger value="academies">
            <GraduationCap className="mr-1.5 size-4" /> Academies
          </TabsTrigger>
          <TabsTrigger value="officials">
            <Scale className="mr-1.5 size-4" /> Umpires &amp; scorers
          </TabsTrigger>
          <TabsTrigger value="recruitment">
            <Megaphone className="mr-1.5 size-4" /> Recruitment
          </TabsTrigger>
        </TabsList>
        <TabsContent value="clubs">
          <Clubs />
        </TabsContent>
        <TabsContent value="academies">
          <Academies />
        </TabsContent>
        <TabsContent value="officials">
          <Officials />
        </TabsContent>
        <TabsContent value="recruitment">
          <RecruitmentList />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Clubs() {
  const { user, hasRole } = useAuth();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 350);
  const { data, error, loading, refetch } = useApi<Club[]>("/clubs", { query: { q: dq || undefined, pageSize: 30 } });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input placeholder="Search clubs & associations" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        {user && (hasRole("club_association") || hasRole("administrator")) ? <OrgDialog kind="club" onCreated={refetch} /> : null}
      </div>
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Building2} title="No clubs yet" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((c) => (
            <Link key={c.id} href={`/clubs/${c.id}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-center gap-3">
                  <Avatar name={c.name} src={c.logoUrl} size="lg" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate font-semibold">{c.name}</h3>
                      <DemoBadge isDemo={/\(Demo\)/.test(c.name)} />
                      {c.isVerified ? <Badge variant="success">Verified</Badge> : null}
                    </div>
                    <div className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="size-3" /> {[c.city, c.state, c.country].filter(Boolean).join(", ")}
                      {c.foundedYear ? ` · est. ${c.foundedYear}` : ""}
                    </div>
                  </div>
                </div>
                {c.description ? <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{c.description}</p> : null}
                <div className="mt-3 flex gap-3 text-xs text-muted-foreground">
                  <span>{c.teamCount} teams</span>
                  <span>{c.memberCount} members</span>
                  {c.membershipFeeMinor ? <span className="ml-auto font-mono">{formatMoney(c.membershipFeeMinor, c.currency)}/yr</span> : null}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function Academies() {
  const { user, hasRole } = useAuth();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 350);
  const { data, error, loading, refetch } = useApi<Academy[]>("/academies", { query: { q: dq || undefined, pageSize: 30 } });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input placeholder="Search academies" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        {user && (hasRole("coach_academy") || hasRole("administrator")) ? <OrgDialog kind="academy" onCreated={refetch} /> : null}
      </div>
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={GraduationCap} title="No academies yet" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((a) => (
            <Link key={a.id} href={`/academies/${a.id}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-center gap-3">
                  <Avatar name={a.name} src={a.logoUrl} size="lg" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate font-semibold">{a.name}</h3>
                      <DemoBadge isDemo={/\(Demo\)/.test(a.name)} />
                    </div>
                    <div className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="size-3" /> {[a.city, a.country].filter(Boolean).join(", ")}
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {pgArray(a.disciplines).map((d) => (
                    <Badge key={d} variant="muted">
                      {humanize(d)}
                    </Badge>
                  ))}
                  {pgArray(a.ageCategories).map((d) => (
                    <Badge key={d} variant="secondary">
                      {humanize(d)}
                    </Badge>
                  ))}
                </div>
                <div className="mt-3 flex gap-3 text-xs text-muted-foreground">
                  <span>{a.programCount} programmes</span>
                  {a.monthlyFeeMinor ? <span className="ml-auto font-mono">{formatMoney(a.monthlyFeeMinor, a.currency)}/mo</span> : null}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function Officials() {
  const { user, hasRole } = useAuth();
  const [role, setRole] = useState("");
  const [city, setCity] = useState("");
  const dCity = useDebounced(city, 350);
  const { data, error, loading, refetch } = useApi<Official[]>("/officials", { query: { role: role || undefined, city: dCity || undefined, pageSize: 30 } });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <NativeSelect value={role} onChange={(e) => setRole(e.target.value)} className="w-44">
          <option value="">Umpires & scorers</option>
          <option value="umpire">Umpires</option>
          <option value="scorer">Scorers</option>
          <option value="referee">Referees</option>
        </NativeSelect>
        <Input placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className="max-w-xs" />
        {user && (hasRole("umpire_scorer") || hasRole("administrator")) ? (
          <Button asChild variant="outline" className="ml-auto">
            <Link href="/officials/me">My official profile</Link>
          </Button>
        ) : null}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">Organisers assign officials from a match or tournament page. Ratings come from completed assignments only.</p>
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Scale} title="No officials listed" description={
            <>
              Umpires and scorers with the umpire / scorer role can{" "}
              <Link href="/officials/me" className="underline">
                create a profile
              </Link>{" "}
              to appear here.
            </>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((o) => (
            <Card key={o.userId} className="p-4">
              <div className="flex items-center gap-3">
                <Avatar name={o.fullName} src={o.avatarUrl} size="lg" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Link href={`/players/${o.userId}`} className="truncate font-semibold hover:text-primary">
                      {o.fullName}
                    </Link>
                    <DemoBadge isDemo={o.isDemo} />
                    {o.isVerified ? <Badge variant="success">Verified</Badge> : null}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {pgArray(o.roles).map(humanize).join(" · ")} · {o.experienceYears} yrs
                  </div>
                </div>
              </div>
              <div className="mt-3 grid gap-1 text-xs text-muted-foreground">
                {o.certificationLevel ? (
                  <div>
                    {o.certificationLevel}
                    {o.certificationBody ? ` — ${o.certificationBody}` : ""}
                  </div>
                ) : null}
                <div className="inline-flex items-center gap-1">
                  <MapPin className="size-3" /> {[o.city, o.country].filter(Boolean).join(", ")}
                  {o.travelRadiusKm ? ` · travels ${o.travelRadiusKm} km` : ""} · {humanize(o.availability)}
                </div>
                <div className="flex items-center justify-between">
                  <span>
                    {o.matchesOfficiated} matches · <Star className={`inline size-3 ${o.ratingCount ? "fill-gold text-gold" : ""}`} /> {o.ratingCount ? `${Number(o.ratingAvg).toFixed(1)} (${o.ratingCount})` : "unrated"}
                  </span>
                  {o.ratePerMatchMinor ? <span className="font-mono text-primary">{formatMoney(o.ratePerMatchMinor, o.currency)}/match</span> : null}
                </div>
                {!o.acceptingAssignments ? <span className="text-warning">Not accepting assignments</span> : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function RecruitmentList() {
  const { user } = useAuth();
  const [role, setRole] = useState("");
  const [city, setCity] = useState("");
  const dCity = useDebounced(city, 350);
  const { data, error, loading, refetch } = useApi<Recruitment[]>("/recruitment", { query: { role: role || undefined, city: dCity || undefined, pageSize: 30 }, deps: [user?.id] });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <NativeSelect value={role} onChange={(e) => setRole(e.target.value)} className="w-44">
          <option value="">Any role</option>
          {PlayingRole.options.map((r) => (
            <option key={r} value={r}>
              {humanize(r)}
            </option>
          ))}
        </NativeSelect>
        <Input placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className="max-w-xs" />
        {user ? <RecruitmentDialog onCreated={refetch} /> : null}
      </div>
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Megaphone} title="No open recruitment calls" description="Captains and managers can post one for their team." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((r) => (
            <Link key={r.id} href={`/recruitment/${r.id}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-start gap-3">
                  <Avatar name={r.teamName} src={r.teamLogo} />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">{r.title}</h3>
                    <div className="text-xs text-muted-foreground">
                      {r.teamName} · {[r.city, r.country].filter(Boolean).join(", ") || "—"}
                      {r.trialDate ? ` · trial ${formatDate(r.trialDate)}` : ""}
                    </div>
                  </div>
                  {r.status !== "open" ? <Badge variant="muted">{humanize(r.status)}</Badge> : null}
                </div>
                {r.description ? <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{r.description}</p> : null}
                <div className="mt-2 flex flex-wrap gap-1">
                  {pgArray(r.rolesNeeded).map((x) => (
                    <Badge key={x} variant="secondary">
                      {humanize(x)}
                    </Badge>
                  ))}
                  {r.skillLevel ? <Badge variant="muted">{humanize(r.skillLevel)}</Badge> : null}
                  {r.ageCategory ? <Badge variant="muted">{humanize(r.ageCategory)}</Badge> : null}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function OrgDialog({ kind, onCreated }: { kind: "club" | "academy"; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [f, setF] = useState({ name: "", description: "", country: "", state: "", city: "", website: "", foundedYear: "", fee: "", currency: "USD" });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" /> {kind === "club" ? "Register club" : "Register academy"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{kind === "club" ? "Register a club or association" : "Register an academy"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Name *" error={errors.name}>
            <Input value={f.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Description">
            <Textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Country *" error={errors.country}>
              <Input value={f.country} onChange={(e) => set("country", e.target.value)} />
            </Field>
            <Field label="State">
              <Input value={f.state} onChange={(e) => set("state", e.target.value)} />
            </Field>
            <Field label="City">
              <Input value={f.city} onChange={(e) => set("city", e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {kind === "club" ? (
              <>
                <Field label="Website" error={errors.website}>
                  <Input value={f.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" />
                </Field>
                <Field label="Founded">
                  <Input type="number" value={f.foundedYear} onChange={(e) => set("foundedYear", e.target.value)} />
                </Field>
              </>
            ) : null}
            <Field label={kind === "club" ? "Membership fee / yr" : "Monthly fee"}>
              <Input type="number" min={0} value={f.fee} onChange={(e) => set("fee", e.target.value)} />
            </Field>
          </div>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setErrors({});
              try {
                const money = f.fee ? { amountMinor: Math.round(Number(f.fee) * 100), currency: f.currency } : null;
                const base = { name: f.name, description: f.description || null, country: f.country, state: f.state || null, city: f.city || null };
                await api.post(kind === "club" ? "/clubs" : "/academies", kind === "club" ? { ...base, website: f.website || null, foundedYear: f.foundedYear ? Number(f.foundedYear) : null, membershipFee: money } : { ...base, monthlyFee: money });
                toast.success("Registered");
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
            Register
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RecruitmentDialog({ onCreated }: { onCreated: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const teams = useApi<{ id: string; name: string }[]>(open && user ? "/teams" : null, { query: { mine: true, pageSize: 50 }, deps: [open, user?.id] });
  const [f, setF] = useState({ teamId: "", title: "", description: "", roles: [] as string[], city: "", country: "", trialDate: "" });
  const set = (k: keyof typeof f, v: string | string[]) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" /> Post recruitment call
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recruit players for your team</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Team *" error={errors.teamId}>
            <NativeSelect value={f.teamId} onChange={(e) => set("teamId", e.target.value)}>
              <option value="">Select a team you manage</option>
              {(teams.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Title *" error={errors.title}>
            <Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Looking for an opening bowler for the summer league" />
          </Field>
          <Field label="Details">
            <Textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <Field label="Roles needed">
            <div className="flex flex-wrap gap-1.5 pt-1">
              {PlayingRole.options.map((r) => {
                const on = f.roles.includes(r);
                return (
                  <button key={r} type="button" onClick={() => set("roles", on ? f.roles.filter((x) => x !== r) : [...f.roles, r])} className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}>
                    {humanize(r)}
                  </button>
                );
              })}
            </div>
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="City">
              <Input value={f.city} onChange={(e) => set("city", e.target.value)} />
            </Field>
            <Field label="Country">
              <Input value={f.country} onChange={(e) => set("country", e.target.value)} />
            </Field>
            <Field label="Trial date">
              <Input type="date" value={f.trialDate} onChange={(e) => set("trialDate", e.target.value)} />
            </Field>
          </div>
          <Button
            loading={busy}
            disabled={!f.teamId || !f.title.trim()}
            onClick={async () => {
              setBusy(true);
              setErrors({});
              try {
                await api.post("/recruitment", { teamId: f.teamId, title: f.title, description: f.description || null, rolesNeeded: f.roles, city: f.city || null, country: f.country || null, trialDate: f.trialDate || null });
                toast.success("Recruitment call posted");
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
            Post
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function OrganisationsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <OrganisationsInner />
    </Suspense>
  );
}

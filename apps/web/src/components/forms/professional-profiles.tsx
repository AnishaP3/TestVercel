"use client";

import { AnalysisCategory, Availability, MATCH_FORMAT_LABELS, MatchFormat, SponsorshipCategory, type UserRole } from "@smart-cricket/types";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ListSkeleton, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Checkbox, Switch } from "@/components/ui/misc";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { humanize, pgArray } from "@/lib/utils";

/*
 * Self-service editors for the three "professional" profiles that make a user discoverable in a marketplace:
 * analysts (Smart Analysis), sponsors (Smart Sponsors) and umpires/scorers (officials directory).
 * Each mirrors the Zod input schema in packages/types; the API validates with the same schema and returns
 * field errors that are shown inline. Nothing here marks a profile as verified — verification is requested
 * separately under Settings → Verification and decided by an administrator.
 */

const CURRENCIES = ["CAD", "USD", "GBP", "AUD", "INR", "EUR", "NZD", "ZAR", "AED", "PKR", "LKR", "BDT"];
const LANGUAGES: [string, string][] = [
  ["en", "English"],
  ["hi", "Hindi"],
  ["ur", "Urdu"],
  ["bn", "Bengali"],
  ["ta", "Tamil"],
  ["te", "Telugu"],
  ["pa", "Punjabi"],
  ["si", "Sinhala"],
  ["fr", "French"],
  ["es", "Spanish"],
  ["af", "Afrikaans"],
  ["ar", "Arabic"],
];

const money = (major: string, currency: string) => ({ amountMinor: Math.round(Number(major || "0") * 100), currency });
const major = (minor: number | null | undefined) => (minor == null ? "" : (minor / 100).toFixed(2));
const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

function CheckGroup<T extends string>({ options, value, onChange, labelFor = humanize, error }: { options: readonly T[]; value: T[]; onChange: (next: T[]) => void; labelFor?: (v: T) => string; error?: string }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const checked = value.includes(o);
          return (
            <label key={o} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm ${checked ? "border-primary/60 bg-primary/10" : "border-border"}`}>
              <Checkbox checked={checked} onCheckedChange={() => onChange(toggle(value, o))} />
              {labelFor(o)}
            </label>
          );
        })}
      </div>
      {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

/** Shared page chrome: sign-in prompt, role gate, loading. */
export function ProfileGate({ role, roleLabel, title, eyebrow, description, backHref, backLabel, children }: { role: UserRole; roleLabel: string; title: string; eyebrow: string; description: string; backHref: string; backLabel: string; children: React.ReactNode }) {
  const { user, loading, hasRole } = useAuth();
  if (loading) return <ListSkeleton rows={4} />;
  if (!user) {
    return (
      <EmptyState
        title="Sign in to manage this profile"
        description={`${title} is available to signed-in ${roleLabel}s.`}
        action={
          <Button asChild>
            <Link href={`/auth/login?next=${encodeURIComponent(backHref)}`}>Sign in</Link>
          </Button>
        }
      />
    );
  }
  if (!hasRole(role) && !hasRole("administrator")) {
    return (
      <EmptyState
        title={`Add the ${roleLabel} role first`}
        description={`Your account does not have the ${roleLabel} role. Add it under Settings → Roles, then come back to create your profile.`}
        action={
          <div className="flex gap-2">
            <Button asChild>
              <Link href="/settings?tab=roles">Manage roles</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={backHref}>{backLabel}</Link>
            </Button>
          </div>
        }
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        actions={
          <Button asChild variant="outline">
            <Link href={backHref}>{backLabel}</Link>
          </Button>
        }
      />
      <p className="mb-5 text-xs text-muted-foreground">
        Profiles are shown as <Badge variant="outline">self-described</Badge> until an administrator approves a verification request (<Link href="/settings?tab=verification" className="underline">Settings → Verification</Link>). Ratings and completed counts come only from work done on the platform.
      </p>
      {children}
    </>
  );
}

/* ───────────────────────────── Analyst ───────────────────────────── */

interface AnalystRow {
  userId: string;
  headline: string;
  bio: string;
  specializations: string[] | string;
  experienceYears: number;
  qualifications: string[] | string;
  languages: string[] | string;
  basePriceMinor: number;
  currency: string;
  turnaroundHours: number;
  acceptingRequests: boolean;
  sampleReportUrl: string | null;
  ratingAvg: number | string | null;
  ratingCount: number;
  completedRequests: number;
  isVerified: boolean;
}

interface AnalystForm {
  headline: string;
  bio: string;
  specializations: AnalysisCategory[];
  experienceYears: string;
  qualifications: string;
  languages: string[];
  basePrice: string;
  currency: string;
  turnaroundHours: string;
  acceptingRequests: boolean;
  sampleReportUrl: string;
}

const EMPTY_ANALYST: AnalystForm = { headline: "", bio: "", specializations: [], experienceYears: "0", qualifications: "", languages: ["en"], basePrice: "", currency: "CAD", turnaroundHours: "72", acceptingRequests: true, sampleReportUrl: "" };

function analystToForm(a: AnalystRow): AnalystForm {
  return {
    headline: a.headline,
    bio: a.bio ?? "",
    specializations: pgArray(a.specializations) as AnalysisCategory[],
    experienceYears: String(a.experienceYears ?? 0),
    qualifications: pgArray(a.qualifications).join("\n"),
    languages: pgArray(a.languages).length ? pgArray(a.languages) : ["en"],
    basePrice: major(a.basePriceMinor),
    currency: a.currency,
    turnaroundHours: String(a.turnaroundHours ?? 72),
    acceptingRequests: a.acceptingRequests,
    sampleReportUrl: a.sampleReportUrl ?? "",
  };
}

export function AnalystProfileEditor() {
  const { user } = useAuth();
  // There is no GET /analysts/me — the public profile endpoint is keyed by user id, so read our own.
  const existing = useApi<AnalystRow>(user ? `/analysts/${user.id}` : null, { deps: [user?.id] });
  if (existing.status === null) return <ListSkeleton rows={4} />;
  const row = existing.error ? null : existing.data;
  return <AnalystProfileForm key={row ? "edit" : "new"} initial={row ? analystToForm(row) : EMPTY_ANALYST} stats={row} onSaved={() => existing.refetch()} />;
}

function AnalystProfileForm({ initial, stats, onSaved }: { initial: AnalystForm; stats: AnalystRow | null; onSaved: () => void }) {
  const [f, setF] = useState<AnalystForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AnalystForm>(k: K, v: AnalystForm[K]) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (f.headline.trim().length < 3) local.headline = "Add a short headline (at least 3 characters)";
    if (!f.specializations.length) local.specializations = "Pick at least one specialisation";
    if (f.basePrice.trim() === "" || !(Number(f.basePrice) >= 0)) local.basePrice = "Enter a base price (0 is allowed)";
    if (!f.languages.length) local.languages = "Pick at least one language";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await api.put("/analysts/me/profile", {
        headline: f.headline.trim(),
        bio: f.bio.trim(),
        specializations: f.specializations,
        experienceYears: Number(f.experienceYears || "0"),
        qualifications: lines(f.qualifications),
        languages: f.languages,
        basePrice: money(f.basePrice, f.currency),
        turnaroundHours: Number(f.turnaroundHours || "72"),
        acceptingRequests: f.acceptingRequests,
        sampleReportUrl: f.sampleReportUrl.trim() || null,
      });
      toast.success(stats ? "Analyst profile updated" : "Analyst profile published");
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      {stats ? (
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="secondary">{stats.completedRequests} completed</Badge>
          <Badge variant="secondary">{stats.ratingCount ? `${Number(stats.ratingAvg ?? 0).toFixed(1)} ★ from ${stats.ratingCount}` : "No ratings yet"}</Badge>
          {stats.isVerified ? <Badge variant="success">Verified</Badge> : <Badge variant="outline">Self-described</Badge>}
        </div>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>What you offer</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Headline" required error={errors.headline} hint="Shown on the marketplace card.">
            <Input value={f.headline} onChange={(e) => set("headline", e.target.value)} placeholder="Level 2 coach — batting technique & match-footage breakdowns" maxLength={120} />
          </Field>
          <Field label="About your analysis" error={errors.bio} hint="How you work, what the report contains, turnaround expectations. Reports are written by you; disclose any AI drafting assistance.">
            <Textarea rows={5} value={f.bio} onChange={(e) => set("bio", e.target.value)} maxLength={3000} />
          </Field>
          <Field label="Specialisations" required error={errors.specializations}>
            <CheckGroup options={AnalysisCategory.options} value={f.specializations} onChange={(v) => set("specializations", v)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Years of experience" error={errors.experienceYears}>
              <Input type="number" min={0} max={60} value={f.experienceYears} onChange={(e) => set("experienceYears", e.target.value)} />
            </Field>
            <Field label="Typical turnaround (hours)" error={errors.turnaroundHours}>
              <Input type="number" min={1} max={720} value={f.turnaroundHours} onChange={(e) => set("turnaroundHours", e.target.value)} />
            </Field>
            <Field label="Sample report URL" error={errors.sampleReportUrl} hint="Optional public link.">
              <Input type="url" value={f.sampleReportUrl} onChange={(e) => set("sampleReportUrl", e.target.value)} placeholder="https://" />
            </Field>
          </div>
          <Field label="Qualifications" error={errors.qualifications} hint="One per line (max 10).">
            <Textarea rows={3} value={f.qualifications} onChange={(e) => set("qualifications", e.target.value)} placeholder={"ICC Level 2 coaching\nBSc Sports Science"} />
          </Field>
          <Field label="Languages" required error={errors.languages}>
            <CheckGroup options={[...LANGUAGES.map(([c]) => c), ...f.languages.filter((c) => !LANGUAGES.some(([x]) => x === c))]} value={f.languages} onChange={(v) => set("languages", v)} labelFor={(c) => LANGUAGES.find(([x]) => x === c)?.[1] ?? c.toUpperCase()} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Pricing & availability</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <Field label="Base price per request" required error={errors.basePrice} hint="Payments run in test mode until a provider is configured — nothing is charged.">
              <Input type="number" min={0} step="0.01" value={f.basePrice} onChange={(e) => set("basePrice", e.target.value)} />
            </Field>
            <Field label="Currency">
              <NativeSelect value={f.currency} onChange={(e) => set("currency", e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={f.acceptingRequests} onCheckedChange={(v) => set("acceptingRequests", v)} />
            Accepting new requests
          </label>
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : stats ? "Save changes" : "Publish profile"}
        </Button>
      </div>
    </form>
  );
}

/* ───────────────────────────── Sponsor ───────────────────────────── */

interface SponsorRow {
  businessName: string;
  logoUrl: string | null;
  industry: string;
  website: string | null;
  country: string;
  city: string | null;
  description: string | null;
  annualBudgetMinor: number | null;
  currency: string;
  preferredCategories: string[] | string;
  preferredFormats: string[] | string;
  contactEmail: string | null;
  isVerified?: boolean;
}

interface SponsorForm {
  businessName: string;
  logoUrl: string;
  industry: string;
  website: string;
  country: string;
  city: string;
  description: string;
  annualBudget: string;
  currency: string;
  preferredCategories: SponsorshipCategory[];
  preferredFormats: MatchFormat[];
  contactEmail: string;
}

const EMPTY_SPONSOR: SponsorForm = { businessName: "", logoUrl: "", industry: "", website: "", country: "", city: "", description: "", annualBudget: "", currency: "CAD", preferredCategories: [], preferredFormats: [], contactEmail: "" };

function sponsorToForm(s: SponsorRow): SponsorForm {
  return {
    businessName: s.businessName,
    logoUrl: s.logoUrl ?? "",
    industry: s.industry,
    website: s.website ?? "",
    country: s.country,
    city: s.city ?? "",
    description: s.description ?? "",
    annualBudget: major(s.annualBudgetMinor),
    currency: s.currency,
    preferredCategories: pgArray(s.preferredCategories) as SponsorshipCategory[],
    preferredFormats: pgArray(s.preferredFormats) as MatchFormat[],
    contactEmail: s.contactEmail ?? "",
  };
}

export function SponsorProfileEditor() {
  const { user } = useAuth();
  const existing = useApi<SponsorRow | null>(user ? "/sponsors/me/profile" : null, { deps: [user?.id] });
  if (existing.status === null) return <ListSkeleton rows={4} />;
  const row = existing.data ?? null;
  return <SponsorProfileForm key={row ? "edit" : "new"} initial={row ? sponsorToForm(row) : EMPTY_SPONSOR} existing={row} onSaved={() => existing.refetch()} />;
}

function SponsorProfileForm({ initial, existing, onSaved }: { initial: SponsorForm; existing: SponsorRow | null; onSaved: () => void }) {
  const { user } = useAuth();
  const [f, setF] = useState<SponsorForm>(initial.country ? initial : { ...initial, country: user?.country ?? "", city: user?.city ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof SponsorForm>(k: K, v: SponsorForm[K]) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (f.businessName.trim().length < 2) local.businessName = "Business name is required";
    if (f.industry.trim().length < 2) local.industry = "Industry is required";
    if (f.country.trim().length < 2) local.country = "Country is required";
    if (!f.preferredCategories.length) local.preferredCategories = "Pick at least one category you sponsor";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await api.put("/sponsors/me/profile", {
        businessName: f.businessName.trim(),
        logoUrl: f.logoUrl.trim() || null,
        industry: f.industry.trim(),
        website: f.website.trim() || null,
        country: f.country.trim(),
        city: f.city.trim() || null,
        description: f.description.trim() || null,
        annualBudget: f.annualBudget.trim() === "" ? null : money(f.annualBudget, f.currency),
        preferredCategories: f.preferredCategories,
        preferredFormats: f.preferredFormats,
        contactEmail: f.contactEmail.trim() || null,
      });
      toast.success(existing ? "Sponsor profile updated" : "Sponsor profile created");
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Business</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business name" required error={errors.businessName}>
              <Input value={f.businessName} onChange={(e) => set("businessName", e.target.value)} maxLength={140} />
            </Field>
            <Field label="Industry" required error={errors.industry}>
              <Input value={f.industry} onChange={(e) => set("industry", e.target.value)} placeholder="Sports retail, finance, hospitality…" maxLength={100} />
            </Field>
            <Field label="Website" error={errors.website}>
              <Input type="url" value={f.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" />
            </Field>
            <Field label="Logo URL" error={errors.logoUrl} hint="Optional public image link.">
              <Input type="url" value={f.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://" />
            </Field>
            <Field label="Country" required error={errors.country}>
              <Input value={f.country} onChange={(e) => set("country", e.target.value)} maxLength={100} />
            </Field>
            <Field label="City" error={errors.city}>
              <Input value={f.city} onChange={(e) => set("city", e.target.value)} maxLength={120} />
            </Field>
          </div>
          <Field label="About" error={errors.description} hint="What you look for in a partnership and what you offer beyond money (kit, venues, media).">
            <Textarea rows={4} value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={3000} />
          </Field>
          <Field label="Contact e-mail" error={errors.contactEmail} hint="Kept private — proposal discussion happens in-platform; this is for the platform team to reach you.">
            <Input type="email" value={f.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>What you sponsor</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Categories" required error={errors.preferredCategories}>
            <CheckGroup options={SponsorshipCategory.options} value={f.preferredCategories} onChange={(v) => set("preferredCategories", v)} />
          </Field>
          <Field label="Preferred formats" error={errors.preferredFormats}>
            <CheckGroup options={MatchFormat.options} value={f.preferredFormats} onChange={(v) => set("preferredFormats", v)} labelFor={(v) => MATCH_FORMAT_LABELS[v]} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <Field label="Indicative annual budget" error={errors.annualBudget} hint="Optional. Used only to match you with opportunities in range; never shown publicly.">
              <Input type="number" min={0} step="0.01" value={f.annualBudget} onChange={(e) => set("annualBudget", e.target.value)} />
            </Field>
            <Field label="Currency">
              <NativeSelect value={f.currency} onChange={(e) => set("currency", e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : existing ? "Save changes" : "Create sponsor profile"}
        </Button>
      </div>
    </form>
  );
}

/* ───────────────────────────── Official ───────────────────────────── */

const OFFICIAL_ROLES = ["umpire", "scorer", "referee"] as const;
type OfficialRole = (typeof OFFICIAL_ROLES)[number];

interface OfficialRow {
  roles: string[] | string;
  certificationLevel: string | null;
  certificationBody: string | null;
  experienceYears: number;
  ratePerMatchMinor: number | null;
  currency: string;
  travelRadiusKm: number | null;
  availability: Availability;
  acceptingAssignments: boolean;
  matchesOfficiated?: number;
  ratingAvg?: number | string | null;
  ratingCount?: number;
  isVerified?: boolean;
}

interface OfficialForm {
  roles: OfficialRole[];
  certificationLevel: string;
  certificationBody: string;
  experienceYears: string;
  ratePerMatch: string;
  currency: string;
  travelRadiusKm: string;
  availability: Availability;
  acceptingAssignments: boolean;
}

const EMPTY_OFFICIAL: OfficialForm = { roles: [], certificationLevel: "", certificationBody: "", experienceYears: "0", ratePerMatch: "", currency: "CAD", travelRadiusKm: "", availability: "weekends", acceptingAssignments: true };

function officialToForm(o: OfficialRow): OfficialForm {
  return {
    roles: pgArray(o.roles) as OfficialRole[],
    certificationLevel: o.certificationLevel ?? "",
    certificationBody: o.certificationBody ?? "",
    experienceYears: String(o.experienceYears ?? 0),
    ratePerMatch: major(o.ratePerMatchMinor),
    currency: o.currency ?? "CAD",
    travelRadiusKm: o.travelRadiusKm == null ? "" : String(o.travelRadiusKm),
    availability: o.availability ?? "weekends",
    acceptingAssignments: o.acceptingAssignments,
  };
}

export function OfficialProfileEditor() {
  const { user } = useAuth();
  const existing = useApi<{ profile: OfficialRow | null }>(user ? "/officials/me/profile" : null, { deps: [user?.id] });
  if (existing.status === null) return <ListSkeleton rows={4} />;
  const row = existing.data?.profile ?? null;
  return <OfficialProfileForm key={row ? "edit" : "new"} initial={row ? officialToForm(row) : EMPTY_OFFICIAL} existing={row} onSaved={() => existing.refetch()} />;
}

function OfficialProfileForm({ initial, existing, onSaved }: { initial: OfficialForm; existing: OfficialRow | null; onSaved: () => void }) {
  const [f, setF] = useState<OfficialForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof OfficialForm>(k: K, v: OfficialForm[K]) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!f.roles.length) local.roles = "Pick at least one role";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await api.put("/officials/me/profile", {
        roles: f.roles,
        certificationLevel: f.certificationLevel.trim() || null,
        certificationBody: f.certificationBody.trim() || null,
        experienceYears: Number(f.experienceYears || "0"),
        ratePerMatch: f.ratePerMatch.trim() === "" ? null : money(f.ratePerMatch, f.currency),
        travelRadiusKm: f.travelRadiusKm.trim() === "" ? null : Number(f.travelRadiusKm),
        availability: f.availability,
        acceptingAssignments: f.acceptingAssignments,
      });
      toast.success(existing ? "Official profile updated" : "Official profile created");
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      {existing ? (
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="secondary">{existing.matchesOfficiated ?? 0} matches officiated</Badge>
          <Badge variant="secondary">{existing.ratingCount ? `${Number(existing.ratingAvg ?? 0).toFixed(1)} ★ from ${existing.ratingCount}` : "No ratings yet"}</Badge>
          {existing.isVerified ? <Badge variant="success">Verified</Badge> : <Badge variant="outline">Self-described</Badge>}
        </div>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Roles & certification</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field label="I officiate as" required error={errors.roles}>
            <CheckGroup options={OFFICIAL_ROLES} value={f.roles} onChange={(v) => set("roles", v)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Certification level" error={errors.certificationLevel} hint="As issued — it stays self-described until verified.">
              <Input value={f.certificationLevel} onChange={(e) => set("certificationLevel", e.target.value)} placeholder="Level 1 umpire" maxLength={120} />
            </Field>
            <Field label="Certifying body" error={errors.certificationBody}>
              <Input value={f.certificationBody} onChange={(e) => set("certificationBody", e.target.value)} placeholder="Cricket Canada" maxLength={120} />
            </Field>
            <Field label="Years of experience" error={errors.experienceYears}>
              <Input type="number" min={0} max={60} value={f.experienceYears} onChange={(e) => set("experienceYears", e.target.value)} />
            </Field>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Availability & rate</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Availability">
              <NativeSelect value={f.availability} onChange={(e) => set("availability", e.target.value as Availability)}>
                {Availability.options.map((a) => (
                  <option key={a} value={a}>
                    {humanize(a)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Travel radius (km)" error={errors.travelRadiusKm}>
              <Input type="number" min={0} max={2000} value={f.travelRadiusKm} onChange={(e) => set("travelRadiusKm", e.target.value)} />
            </Field>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Field label="Rate per match" error={errors.ratePerMatch} hint="Optional.">
                <Input type="number" min={0} step="0.01" value={f.ratePerMatch} onChange={(e) => set("ratePerMatch", e.target.value)} />
              </Field>
              <Field label="Currency">
                <NativeSelect value={f.currency} onChange={(e) => set("currency", e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={f.acceptingAssignments} onCheckedChange={(v) => set("acceptingAssignments", v)} />
            Accepting assignments from organisers
          </label>
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : existing ? "Save changes" : "Create official profile"}
        </Button>
      </div>
    </form>
  );
}

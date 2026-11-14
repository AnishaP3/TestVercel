"use client";

import { SelfAssignableRole, type UserRole } from "@smart-cricket/types";
import { BadgeCheck, KeyRound, ShieldAlert, UserCog, UserRoundCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { LocationPicker, type LocationValue } from "@/components/forms/location-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/components/shell/nav";
import { EmptyState, ErrorState, ListSkeleton, Notice, PageHeader } from "@/components/shared/states";
import { api, errorMessage } from "@/lib/api";
import { useAuth, type CurrentUser } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDateTime, humanize } from "@/lib/utils";

const TABS = ["profile", "roles", "security", "verification", "account"] as const;
type Tab = (typeof TABS)[number];

export default function SettingsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <SettingsInner />
    </Suspense>
  );
}

function SettingsInner() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("tab");
  const tab: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : "profile";

  if (loading) return <ListSkeleton rows={4} />;
  if (!user) {
    return (
      <EmptyState
        icon={UserCog}
        title="Sign in to manage your account"
        action={
          <Button asChild>
            <Link href="/auth/login?next=/settings">Sign in</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <PageHeader title="Settings" description="Your profile, roles, password, verification and account." />
      <Tabs value={tab} onValueChange={(v) => router.replace(v === "profile" ? "/settings" : `/settings?tab=${v}`)}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="roles">Roles</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="verification">Verification</TabsTrigger>
          <TabsTrigger value="account">Account</TabsTrigger>
        </TabsList>
        <TabsContent value="profile">
          <ProfileTab user={user} />
        </TabsContent>
        <TabsContent value="roles">
          <RolesTab user={user} />
        </TabsContent>
        <TabsContent value="security">
          <SecurityTab />
        </TabsContent>
        <TabsContent value="verification">
          <VerificationTab user={user} />
        </TabsContent>
        <TabsContent value="account">
          <AccountTab user={user} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ───────────────────────────── profile ───────────────────────────── */

const LANGUAGES: [string, string][] = [
  ["en", "English"],
  ["hi", "हिन्दी (Hindi)"],
  ["ur", "اردو (Urdu)"],
  ["bn", "বাংলা (Bengali)"],
  ["ta", "தமிழ் (Tamil)"],
  ["fr", "Français"],
  ["es", "Español"],
  ["af", "Afrikaans"],
];

function ProfileTab({ user }: { user: CurrentUser }) {
  const { refresh } = useAuth();
  const [form, setForm] = useState({
    fullName: user.fullName,
    phone: user.phone ?? "",
    language: user.language || "en",
    dateOfBirth: user.dateOfBirth ?? "",
    avatarUrl: user.avatarUrl ?? "",
  });
  const [location, setLocation] = useState<LocationValue>({
    country: user.country ?? "",
    countryCode: user.countryCode ?? "",
    state: user.state,
    stateCode: user.stateCode,
    city: user.city,
  });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    if (form.fullName.trim().length < 2) return setErrors({ fullName: "Enter your full name" });
    if (!location.countryCode) return setErrors({ country: "Choose your country" });
    setSaving(true);
    try {
      await api.patch("/auth/me", {
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
        language: form.language,
        dateOfBirth: form.dateOfBirth || null,
        avatarUrl: form.avatarUrl.trim() || null,
        country: location.country,
        countryCode: location.countryCode,
        state: location.state,
        stateCode: location.stateCode,
        city: location.city,
      });
      await refresh();
      toast.success("Profile saved");
    } catch (err) {
      const details = (err as { details?: { fieldErrors?: Record<string, string[]> } }).details?.fieldErrors;
      if (details) setErrors(Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v[0] ?? "Invalid"])));
      toast.error(errorMessage(err, "Could not save profile"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 pt-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Public profile</CardTitle>
          <CardDescription>Shown on your player profile, team pages and scorecards.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-center gap-4">
            <Avatar name={form.fullName} src={form.avatarUrl || null} size="lg" />
            <Field label="Avatar image URL" hint="Paste a link to a square image. Direct uploads become available once storage is configured." className="flex-1">
              <Input value={form.avatarUrl} onChange={(e) => setForm({ ...form, avatarUrl: e.target.value })} placeholder="https://…" />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" required error={errors.fullName}>
              <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </Field>
            <Field label="E-mail" hint={user.emailVerified ? "Verified" : "Not verified yet"}>
              <Input value={user.email} readOnly disabled />
            </Field>
            <Field label="Phone" error={errors.phone} hint="International format, e.g. +1 780 555 0100">
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+1…" />
            </Field>
            <Field label="Language">
              <NativeSelect value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                {LANGUAGES.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Date of birth" error={errors.dateOfBirth} hint={user.isMinor ? "Minor account: guardian consent rules apply" : undefined}>
              <Input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
            </Field>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Location</CardTitle>
          <CardDescription>Used for discovery, local leaderboards and venue search.</CardDescription>
        </CardHeader>
        <CardContent>
          <LocationPicker value={location} onChange={setLocation} errors={errors} />
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Save profile
        </Button>
      </div>
    </form>
  );
}

/* ───────────────────────────── roles ───────────────────────────── */

function RolesTab({ user }: { user: CurrentUser }) {
  const { refresh } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const roles = SelfAssignableRole.options;

  async function toggle(role: UserRole, on: boolean) {
    setBusy(role);
    try {
      if (on) await api.post("/auth/roles", { role });
      else await api.delete(`/auth/roles/${role}`);
      await refresh();
      toast.success(on ? `${ROLE_LABELS[role]} added` : `${ROLE_LABELS[role]} removed`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not update roles"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-4 pt-4">
      <Notice tone="info" title="Roles unlock features; they do not grant verification">
        Add any role that describes how you use SMART CRICKET. The Administrator role is assigned by platform administrators only. Verified badges come from the verification tab, never from choosing a role.
      </Notice>
      <div className="grid gap-3 sm:grid-cols-2">
        {roles.map((role) => {
          const active = user.roles.includes(role);
          const last = active && user.roles.filter((r) => r !== "administrator").length <= 1;
          return (
            <Card key={role} className={active ? "border-primary/40" : undefined}>
              <CardContent className="flex items-start justify-between gap-3 p-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {ROLE_LABELS[role]}
                    {active ? <Badge variant="secondary">active</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</p>
                </div>
                <Button size="sm" variant={active ? "outline" : "default"} loading={busy === role} disabled={last} title={last ? "You must keep at least one role" : undefined} onClick={() => toggle(role, !active)}>
                  {active ? "Remove" : "Add"}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {user.roles.includes("administrator") ? (
        <p className="text-xs text-muted-foreground">
          You also hold the <strong>Administrator</strong> role. Open the <Link href="/admin" className="underline underline-offset-2">admin console</Link>.
        </p>
      ) : null}
    </div>
  );
}

/* ───────────────────────────── security ───────────────────────────── */

function SecurityTab() {
  const { client } = useAuth();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.next.length < 8) return setError("New password must be at least 8 characters");
    if (form.next !== form.confirm) return setError("Passwords do not match");
    setSaving(true);
    try {
      await client.changePassword(form.current, form.next);
      setForm({ current: "", next: "", confirm: "" });
      toast.success("Password changed");
    } catch (err) {
      setError(errorMessage(err, "Could not change password"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-4 pt-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <KeyRound className="size-4 text-primary" /> Change password
          </CardTitle>
          <CardDescription>{client.kind === "supabase" ? "Managed by Supabase Auth." : "Local development sign-in: passwords are stored hashed by the API."}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid max-w-md gap-3">
            {client.kind === "local" ? (
              <Field label="Current password" required>
                <Input type="password" autoComplete="current-password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />
              </Field>
            ) : null}
            <Field label="New password" required hint="At least 8 characters">
              <Input type="password" autoComplete="new-password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} />
            </Field>
            <Field label="Confirm new password" required error={error ?? undefined}>
              <Input type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
            </Field>
            <div>
              <Button type="submit" loading={saving}>
                Update password
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Sessions</CardTitle>
          <CardDescription>Signing out ends the session on this device. Password changes do not sign out other devices automatically.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" asChild>
            <Link href="/auth/forgot-password">Forgot your current password?</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/* ───────────────────────────── verification ───────────────────────────── */

interface VerificationRow {
  id: string;
  type: string;
  entityId: string | null;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
}

const VERIFICATION_TYPES: { value: string; label: string; needsEntity: "team" | "tournament" | "venue" | "club" | "academy" | null; roles?: UserRole[] }[] = [
  { value: "player_identity", label: "My identity as a player", needsEntity: null },
  { value: "official", label: "My umpire / scorer profile", needsEntity: null, roles: ["umpire_scorer"] },
  { value: "analyst", label: "My analyst profile", needsEntity: null, roles: ["analyst"] },
  { value: "sponsor", label: "My sponsor profile", needsEntity: null, roles: ["sponsor"] },
  { value: "team", label: "A team I manage", needsEntity: "team" },
  { value: "tournament", label: "A tournament I organise", needsEntity: "tournament", roles: ["tournament_organizer"] },
  { value: "venue", label: "A venue I list", needsEntity: "venue", roles: ["venue_provider"] },
  { value: "club", label: "A club / association", needsEntity: "club", roles: ["club_association"] },
  { value: "academy", label: "An academy", needsEntity: "academy", roles: ["coach_academy"] },
];

function VerificationTab({ user }: { user: CurrentUser }) {
  const mine = useApi<VerificationRow[]>("/verification-requests/mine");
  const [type, setType] = useState("player_identity");
  const [entityId, setEntityId] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const chosen = VERIFICATION_TYPES.find((t) => t.value === type)!;
  const managedTeams = user.teams.filter((t) => ["owner", "captain", "manager", "vice_captain"].includes(t.role));

  useEffect(() => {
    setEntityId(chosen.needsEntity === "team" ? (managedTeams[0]?.id ?? "") : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (chosen.needsEntity && !entityId) return toast.error("Choose or paste the ID of what you want verified");
    setSaving(true);
    try {
      await api.post("/verification-requests", { type, entityId: chosen.needsEntity ? entityId : undefined, note: note.trim() || undefined, documentPaths: [] });
      toast.success("Verification requested — an administrator will review it");
      setNote("");
      await mine.refetch();
    } catch (err) {
      toast.error(errorMessage(err, "Could not submit the request"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-4 pt-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <BadgeCheck className="size-4 text-primary" /> Request verification
          </CardTitle>
          <CardDescription>Administrators review requests manually. Statistics are never marked verified automatically; match verification is done by scorers, organisers and administrators on the match itself.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-3">
            <Field label="What should be verified?">
              <NativeSelect value={type} onChange={(e) => setType(e.target.value)}>
                {VERIFICATION_TYPES.filter((t) => !t.roles || t.roles.some((r) => user.roles.includes(r)) || user.roles.includes("administrator")).map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {chosen.needsEntity === "team" ? (
              <Field label="Team" hint={managedTeams.length ? undefined : "You do not manage any team yet"}>
                <NativeSelect value={entityId} onChange={(e) => setEntityId(e.target.value)}>
                  <option value="">Choose a team</option>
                  {managedTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            ) : chosen.needsEntity ? (
              <Field label={`${humanize(chosen.needsEntity)} ID`} hint="Copy it from the page URL">
                <Input value={entityId} onChange={(e) => setEntityId(e.target.value)} placeholder="UUID" />
              </Field>
            ) : null}
            <Field label="Supporting note" hint="Registration numbers, affiliation, links to official records…">
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Notice tone="info">Document uploads become available once file storage is configured; until then, describe your evidence in the note.</Notice>
            <div>
              <Button type="submit" loading={saving}>
                Submit request
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">My requests</CardTitle>
        </CardHeader>
        <CardContent>
          {mine.loading && !mine.data ? (
            <ListSkeleton rows={3} />
          ) : mine.error ? (
            <ErrorState message={mine.error} retry={mine.refetch} />
          ) : !mine.data?.length ? (
            <EmptyState compact icon={UserRoundCheck} title="No verification requests yet" />
          ) : (
            <ul className="divide-y divide-border">
              {mine.data.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                  <div>
                    <div className="font-medium">{humanize(r.type)}</div>
                    <div className="text-xs text-muted-foreground">
                      Requested {formatDateTime(r.createdAt)}
                      {r.decidedAt ? ` · decided ${formatDateTime(r.decidedAt)}` : ""}
                    </div>
                    {r.decisionNote ? <p className="mt-1 text-xs">Reviewer: {r.decisionNote}</p> : null}
                  </div>
                  <Badge variant={r.status === "approved" ? "default" : r.status === "rejected" ? "destructive" : "gold"}>{r.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ───────────────────────────── account ───────────────────────────── */

function AccountTab({ user }: { user: CurrentUser }) {
  const { signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  async function deactivate() {
    setBusy(true);
    try {
      await api.delete("/auth/account");
      toast.success("Account deactivated");
      await signOut();
    } catch (err) {
      toast.error(errorMessage(err, "Could not deactivate the account"));
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 pt-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Account</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-1 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Member since</span>
            <span>{formatDateTime(user.createdAt)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Status</span>
            <span>{humanize(user.status)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Account ID</span>
            <span className="font-mono text-xs">{user.id}</span>
          </div>
        </CardContent>
      </Card>
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm text-destructive">
            <ShieldAlert className="size-4" /> Deactivate account
          </CardTitle>
          <CardDescription>
            Your profile is hidden and you are signed out everywhere. Match records you appear in are retained for the integrity of other players&apos; statistics. An administrator can reactivate the account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={() => setOpen(true)}>
            Deactivate my account
          </Button>
        </CardContent>
      </Card>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deactivate your account?</DialogTitle>
            <DialogDescription>
              Type <span className="font-mono">{user.email}</span> to confirm.
            </DialogDescription>
          </DialogHeader>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={user.email} autoFocus />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Keep my account
            </Button>
            <Button variant="destructive" disabled={confirm.trim().toLowerCase() !== user.email.toLowerCase()} loading={busy} onClick={deactivate}>
              Deactivate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

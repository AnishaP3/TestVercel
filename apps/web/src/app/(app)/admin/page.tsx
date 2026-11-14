"use client";

import { UserRole } from "@smart-cricket/types";
import { Activity, BadgeCheck, Flag, Gavel, Plug, ScrollText, Shield, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROLE_LABELS } from "@/components/shell/nav";
import { EmptyState, ErrorState, ListSkeleton, Notice, PageHeader, Pagination, StatTile } from "@/components/shared/states";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { formatDateTime, humanize, relativeTime } from "@/lib/utils";

const TABS = ["overview", "users", "verification", "reports", "disputes", "audit"] as const;
type Tab = (typeof TABS)[number];

export default function AdminPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <AdminInner />
    </Suspense>
  );
}

function AdminInner() {
  const { user, loading, isAdmin } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("tab");
  const tab: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : "overview";

  if (loading) return <ListSkeleton rows={4} />;
  if (!user || !isAdmin) {
    return (
      <EmptyState
        icon={Shield}
        title="Administrators only"
        description={user ? "Your account does not hold the administrator role." : "Sign in with an administrator account to open the console."}
        action={
          user ? (
            <Button asChild variant="outline">
              <Link href="/dashboard">Back to dashboard</Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href="/auth/login?next=/admin">Sign in</Link>
            </Button>
          )
        }
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader eyebrow="Administration" title="Admin console" description="Platform health, people, verification, moderation and the audit trail. Every action here is written to the append-only audit log." />
      <Tabs value={tab} onValueChange={(v) => router.replace(v === "overview" ? "/admin" : `/admin?tab=${v}`)}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="users">Users & roles</TabsTrigger>
          <TabsTrigger value="verification">Verification</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
          <TabsTrigger value="disputes">Disputes</TabsTrigger>
          <TabsTrigger value="audit">Audit log</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <OverviewTab />
        </TabsContent>
        <TabsContent value="users">
          <UsersTab selfId={user.id} />
        </TabsContent>
        <TabsContent value="verification">
          <VerificationTab />
        </TabsContent>
        <TabsContent value="reports">
          <ReportsTab />
        </TabsContent>
        <TabsContent value="disputes">
          <DisputesTab />
        </TabsContent>
        <TabsContent value="audit">
          <AuditTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ───────────────────────────── overview ───────────────────────────── */

interface Overview {
  users: number;
  newUsers7d: number;
  activeUsers24h: number;
  teams: number;
  matches: number;
  liveMatches: number;
  events24h: number;
  activeTournaments: number;
  pendingVerifications: number;
  openReports: number;
  openDisputes: number;
  pendingRefunds: number;
  settings: { key: string; value: unknown; description: string | null }[] | null;
  integrations: {
    authProvider: string;
    dlsEngine: { name: string; edition: string; validated: boolean } | null;
    ai: { enabled: boolean; model: string | null };
    storage: { enabled: boolean };
    realtime: { postgresListen: boolean };
    payments: { provider: string; mode: string };
  };
}

function OverviewTab() {
  const ov = useApi<Overview>("/admin/overview");
  const [editing, setEditing] = useState<{ key: string; value: string; description: string } | null>(null);
  const [saving, setSaving] = useState(false);

  if (ov.loading && !ov.data) return <ListSkeleton rows={4} className="pt-4" />;
  if (ov.error || !ov.data) return <ErrorState message={ov.error ?? "Overview unavailable"} retry={ov.refetch} className="mt-4" />;
  const d = ov.data;
  const i = d.integrations;

  async function saveSetting() {
    if (!editing) return;
    let value: unknown;
    try {
      value = JSON.parse(editing.value);
    } catch {
      toast.error("Value must be valid JSON (e.g. true, \"test\", 12)");
      return;
    }
    setSaving(true);
    try {
      await api.put(`/admin/settings/${encodeURIComponent(editing.key)}`, { value, description: editing.description || undefined });
      toast.success(`Setting ${editing.key} saved`);
      setEditing(null);
      await ov.refetch();
    } catch (err) {
      toast.error(errorMessage(err, "Could not save the setting"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 pt-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Users" value={d.users} hint={`${d.newUsers7d} new in 7 days · ${d.activeUsers24h} active today`} icon={Users} />
        <StatTile label="Matches" value={d.matches} hint={`${d.liveMatches} live · ${d.events24h} ball events in 24h`} icon={Activity} />
        <StatTile label="Teams / tournaments" value={`${d.teams} / ${d.activeTournaments}`} hint="teams · active tournaments" />
        <StatTile label="Queues" value={d.pendingVerifications + d.openReports + d.openDisputes + d.pendingRefunds} hint={`${d.pendingVerifications} verifications · ${d.openReports} reports · ${d.openDisputes} disputes · ${d.pendingRefunds} refunds`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Plug className="size-4 text-primary" /> Integrations — what is actually configured
          </CardTitle>
          <CardDescription>Truthful status straight from the running API. Nothing here is simulated.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 sm:grid-cols-2">
            <IntegrationRow label="Authentication" ok={i.authProvider === "supabase"} text={i.authProvider === "supabase" ? "Supabase Auth" : "Local development provider (not for production)"} />
            <IntegrationRow label="DLS resource table" ok={Boolean(i.dlsEngine?.validated)} warn={Boolean(i.dlsEngine && !i.dlsEngine.validated)} text={i.dlsEngine ? `${i.dlsEngine.name} (${i.dlsEngine.edition}) — ${i.dlsEngine.validated ? "validated: targets labelled OFFICIAL" : "not validated: targets labelled PROVISIONAL"}` : "Not configured — manual official target entry only"} />
            <IntegrationRow label="Generative AI" ok={i.ai.enabled} text={i.ai.enabled ? `Enabled (${i.ai.model ?? "model unspecified"}) for approved copy features only` : "Disabled — deterministic fallbacks in use"} />
            <IntegrationRow label="File storage" ok={i.storage.enabled} text={i.storage.enabled ? "Supabase Storage enabled" : "Not configured — uploads unavailable"} />
            <IntegrationRow label="Realtime" ok={i.realtime.postgresListen} text={i.realtime.postgresListen ? "PostgreSQL LISTEN/NOTIFY + SSE" : "SSE with polling fallback"} />
            <IntegrationRow label="Payments" ok={false} warn text={`${humanize(i.payments.provider)} provider · ${i.payments.mode.toUpperCase()} mode — no real money moves`} />
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Platform settings</CardTitle>
          <CardDescription>Feature flags and modes. Changing a flag here does not configure the underlying service — it only records intent and is audited.</CardDescription>
        </CardHeader>
        <CardContent>
          {d.settings?.length ? (
            <ul className="divide-y divide-border">
              {d.settings.map((s) => (
                <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-mono text-xs">{s.key}</div>
                    <div className="text-xs text-muted-foreground">{s.description}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{JSON.stringify(s.value)}</code>
                    <Button size="sm" variant="ghost" onClick={() => setEditing({ key: s.key, value: JSON.stringify(s.value), description: s.description ?? "" })}>
                      Edit
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No settings recorded.</p>
          )}
          <div className="mt-3">
            <Button size="sm" variant="outline" onClick={() => setEditing({ key: "", value: "true", description: "" })}>
              New setting
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.key ? `Edit ${editing.key}` : "New platform setting"}</DialogTitle>
            <DialogDescription>Values are JSON. The change is written to the audit log with your account.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <div className="grid gap-3">
              {!editing.key || !d.settings?.some((s) => s.key === editing.key) ? (
                <Field label="Key" required>
                  <Input value={editing.key} onChange={(e) => setEditing({ ...editing, key: e.target.value })} placeholder="feature.some_flag" />
                </Field>
              ) : null}
              <Field label="Value (JSON)" required>
                <Input value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} className="font-mono" />
              </Field>
              <Field label="Description">
                <Input value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              </Field>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button loading={saving} disabled={!editing?.key.trim()} onClick={saveSetting}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function IntegrationRow({ label, text, ok, warn }: { label: string; text: string; ok: boolean; warn?: boolean }) {
  return (
    <li className="flex items-start gap-3 rounded-lg border border-border px-3 py-2 text-sm">
      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${ok ? "bg-emerald-400" : warn ? "bg-amber-400" : "bg-muted-foreground/40"}`} aria-hidden />
      <div>
        <div className="font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{text}</div>
      </div>
    </li>
  );
}

/* ───────────────────────────── users ───────────────────────────── */

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  status: string;
  emailVerified: boolean;
  isDemo: boolean;
  createdAt: string;
  lastSeenAt: string | null;
  roles: UserRole[];
}

const PAGE = 25;

/** API list responses carry totals under `meta.pagination`. */
function pageTotal(meta: unknown): number {
  return Number((meta as { pagination?: { total?: number } } | undefined)?.pagination?.total ?? 0);
}

/** Roles arrive as a string array; tolerate a raw Postgres array literal ("{a,b}") from older API builds. */
function rolesOf(u: { roles: unknown }): UserRole[] {
  const raw = u.roles;
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.replace(/^\{|\}$/g, "").split(",").filter(Boolean) : [];
  return list.filter((r): r is UserRole => UserRole.options.includes(r as UserRole));
}

function UsersTab({ selfId }: { selfId: string }) {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const list = useApi<AdminUserRow[]>("/admin/users", { query: { q: dq || undefined, role: role || undefined, status: status || undefined, page, pageSize: PAGE } });
  const total = pageTotal(list.meta);
  const [rolesFor, setRolesFor] = useState<AdminUserRow | null>(null);
  const [statusFor, setStatusFor] = useState<AdminUserRow | null>(null);

  return (
    <div className="grid gap-4 pt-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_180px_160px]">
        <Input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search by name or e-mail…"
          aria-label="Search users"
        />
        <NativeSelect
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by role"
        >
          <option value="">Any role</option>
          {UserRole.options.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="">Any status</option>
          {["active", "suspended", "deactivated", "deleted"].map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </NativeSelect>
      </div>

      {list.loading && !list.data ? (
        <ListSkeleton rows={8} />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.refetch} />
      ) : !list.data?.length ? (
        <EmptyState compact icon={Users} title="No users match" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2">User</th>
                <th className="px-3 py-2">Roles</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Last seen</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.data.map((u) => (
                <tr key={u.id}>
                  <td className="px-3 py-2">
                    <div className="font-medium">
                      {u.fullName} {u.isDemo ? <Badge variant="demo">demo</Badge> : null}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {u.email} · {[u.city, u.country].filter(Boolean).join(", ") || "—"} {u.emailVerified ? "" : "· e-mail unverified"}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {rolesOf(u).map((r) => (
                        <Badge key={r} variant={r === "administrator" ? "gold" : "muted"} className="text-[10px]">
                          {ROLE_LABELS[r]}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant={u.status === "active" ? "secondary" : "destructive"}>{humanize(u.status)}</Badge>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{u.lastSeenAt ? relativeTime(u.lastSeenAt) : "never"}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setRolesFor(u)}>
                        Roles
                      </Button>
                      <Button size="sm" variant="ghost" disabled={u.id === selfId} title={u.id === selfId ? "You cannot change your own status" : undefined} onClick={() => setStatusFor(u)}>
                        Status
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > PAGE ? <Pagination page={page} pageSize={PAGE} total={total} onPage={setPage} /> : null}

      {rolesFor ? (
        <RolesDialog
          user={rolesFor}
          onClose={() => setRolesFor(null)}
          onSaved={() => {
            setRolesFor(null);
            void list.refetch();
          }}
        />
      ) : null}
      {statusFor ? (
        <StatusDialog
          user={statusFor}
          onClose={() => setStatusFor(null)}
          onSaved={() => {
            setStatusFor(null);
            void list.refetch();
          }}
        />
      ) : null}
    </div>
  );
}

function RolesDialog({ user, onClose, onSaved }: { user: AdminUserRow; onClose: () => void; onSaved: () => void }) {
  const [roles, setRoles] = useState<UserRole[]>(() => rolesOf(user));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!roles.length) return toast.error("Keep at least one role");
    if (reason.trim().length < 3) return toast.error("Give a short reason for the audit log");
    setBusy(true);
    try {
      await api.put(`/admin/users/${user.id}/roles`, { roles, reason: reason.trim() });
      toast.success("Roles updated");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err, "Could not update roles"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Roles — {user.fullName}</DialogTitle>
          <DialogDescription>Replaces the user&apos;s full role set. Granting Administrator gives full access to this console.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {UserRole.options.map((r) => (
            <label key={r} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
              <Checkbox checked={roles.includes(r)} onCheckedChange={(v) => setRoles(v ? [...roles, r] : roles.filter((x) => x !== r))} />
              {ROLE_LABELS[r]}
            </label>
          ))}
        </div>
        <Field label="Reason" required hint="Recorded in the audit log">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={save}>
            Save roles
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StatusDialog({ user, onClose, onSaved }: { user: AdminUserRow; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState(user.status === "active" ? "suspended" : "active");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (reason.trim().length < 3) return toast.error("Give a short reason for the audit log");
    setBusy(true);
    try {
      await api.put(`/admin/users/${user.id}/status`, { status, reason: reason.trim() });
      toast.success(`User ${status}`);
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err, "Could not update status"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Account status — {user.fullName}</DialogTitle>
          <DialogDescription>Suspended and deactivated users cannot sign in. Their match records remain.</DialogDescription>
        </DialogHeader>
        <Field label="New status">
          <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}>
            {["active", "suspended", "deactivated"].map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Reason" required hint="Recorded in the audit log">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={status === "active" ? "default" : "destructive"} loading={busy} onClick={save}>
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────────────────────── verification queue ───────────────────────────── */

interface VerificationRow {
  id: string;
  type: string;
  entityId: string | null;
  note: string | null;
  status: string;
  requesterName: string;
  requesterEmail: string;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
}

function VerificationTab() {
  const [status, setStatus] = useState<"pending" | "approved" | "rejected">("pending");
  const list = useApi<VerificationRow[]>("/admin/verification-requests", { query: { status } });
  const [deciding, setDeciding] = useState<{ row: VerificationRow; decision: "approved" | "rejected" } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide() {
    if (!deciding) return;
    setBusy(true);
    try {
      await api.post(`/admin/verification-requests/${deciding.row.id}/decide`, { decision: deciding.decision, note: note.trim() || undefined });
      toast.success(`Request ${deciding.decision}`);
      setDeciding(null);
      setNote("");
      await list.refetch();
    } catch (err) {
      toast.error(errorMessage(err, "Could not record the decision"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 pt-4">
      <Notice tone="info" title="Verification is always a human decision">
        Approving sets the entity&apos;s verified flag (teams, tournaments, venues, clubs, academies). Player identity, analyst, sponsor and official requests mark the person&apos;s profile. Match statistics are verified separately, per match, and never automatically.
      </Notice>
      <QueueFilter value={status} options={["pending", "approved", "rejected"]} onChange={(v) => setStatus(v as typeof status)} />
      {list.loading && !list.data ? (
        <ListSkeleton rows={4} />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.refetch} />
      ) : !list.data?.length ? (
        <EmptyState compact icon={BadgeCheck} title={`No ${status} requests`} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium">
                  {humanize(r.type)} <span className="text-muted-foreground">· {r.requesterName}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {r.requesterEmail} · {formatDateTime(r.createdAt)}
                  {r.entityId ? (
                    <>
                      {" "}
                      · entity <span className="font-mono">{r.entityId}</span>
                    </>
                  ) : null}
                </div>
                {r.note ? <p className="mt-1 whitespace-pre-wrap text-xs">{r.note}</p> : null}
                {r.decisionNote ? <p className="mt-1 text-xs text-muted-foreground">Decision note: {r.decisionNote}</p> : null}
              </div>
              {status === "pending" ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setDeciding({ row: r, decision: "rejected" })}>
                    Reject
                  </Button>
                  <Button size="sm" onClick={() => setDeciding({ row: r, decision: "approved" })}>
                    Approve
                  </Button>
                </div>
              ) : (
                <Badge variant={r.status === "approved" ? "default" : "destructive"}>{r.status}</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={Boolean(deciding)} onOpenChange={(o) => !o && setDeciding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{deciding?.decision === "approved" ? "Approve" : "Reject"} verification</DialogTitle>
            <DialogDescription>
              {deciding ? `${humanize(deciding.row.type)} requested by ${deciding.row.requesterName}. The requester is notified with your note.` : null}
            </DialogDescription>
          </DialogHeader>
          <Field label="Note to requester" hint={deciding?.decision === "rejected" ? "Explain what is missing" : "Optional"}>
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeciding(null)}>
              Cancel
            </Button>
            <Button variant={deciding?.decision === "approved" ? "default" : "destructive"} loading={busy} onClick={decide}>
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function QueueFilter({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <Button key={o} size="sm" variant={o === value ? "secondary" : "ghost"} onClick={() => onChange(o)}>
          {humanize(o)}
        </Button>
      ))}
    </div>
  );
}

/* ───────────────────────────── reports ───────────────────────────── */

interface ReportRow {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  status: string;
  resolution: string | null;
  reporterName: string;
  createdAt: string;
}

function ReportsTab() {
  const [status, setStatus] = useState("open");
  const list = useApi<ReportRow[]>("/admin/reports", { query: { status } });
  const [acting, setActing] = useState<{ row: ReportRow; next: "reviewing" | "resolved" | "dismissed" } | null>(null);
  const [resolution, setResolution] = useState("");
  const [busy, setBusy] = useState(false);

  async function apply() {
    if (!acting) return;
    setBusy(true);
    try {
      await api.post(`/admin/reports/${acting.row.id}/resolve`, { status: acting.next, resolution: resolution.trim() || undefined });
      toast.success(`Report ${acting.next}`);
      setActing(null);
      setResolution("");
      await list.refetch();
    } catch (err) {
      toast.error(errorMessage(err, "Could not update the report"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 pt-4">
      <QueueFilter value={status} options={["open", "reviewing", "resolved", "dismissed"]} onChange={setStatus} />
      {list.loading && !list.data ? (
        <ListSkeleton rows={4} />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.refetch} />
      ) : !list.data?.length ? (
        <EmptyState compact icon={Flag} title={`No ${status} reports`} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium">
                  {humanize(r.reason)} <span className="text-muted-foreground">· {humanize(r.targetType)}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  Reported by {r.reporterName} · {formatDateTime(r.createdAt)} · target <span className="font-mono">{r.targetId}</span>
                </div>
                {r.details ? <p className="mt-1 whitespace-pre-wrap text-xs">{r.details}</p> : null}
                {r.resolution ? <p className="mt-1 text-xs text-muted-foreground">Resolution: {r.resolution}</p> : null}
              </div>
              {status === "open" || status === "reviewing" ? (
                <div className="flex gap-2">
                  {status === "open" ? (
                    <Button size="sm" variant="ghost" onClick={() => setActing({ row: r, next: "reviewing" })}>
                      Start review
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" onClick={() => setActing({ row: r, next: "dismissed" })}>
                    Dismiss
                  </Button>
                  <Button size="sm" onClick={() => setActing({ row: r, next: "resolved" })}>
                    Resolve
                  </Button>
                </div>
              ) : (
                <Badge variant="muted">{humanize(r.status)}</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={Boolean(acting)} onOpenChange={(o) => !o && setActing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark report as {acting?.next}</DialogTitle>
            <DialogDescription>Moderation actions on the reported content itself (hiding posts, suspending users) are taken on their own pages and are audited separately.</DialogDescription>
          </DialogHeader>
          <Field label="Resolution note">
            <Textarea rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setActing(null)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={apply}>
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ───────────────────────────── disputes ───────────────────────────── */

interface DisputeRow {
  id: string;
  matchId: string;
  category: string;
  description: string;
  status: string;
  resolution: string | null;
  raisedByName: string;
  matchTitle: string | null;
  resultSummary: string | null;
  matchStatus: string;
  createdAt: string;
}

function DisputesTab() {
  const [status, setStatus] = useState("open");
  const list = useApi<DisputeRow[]>("/admin/disputes", { query: { status } });
  const [acting, setActing] = useState<{ row: DisputeRow; next: "under_review" | "resolved" | "rejected" } | null>(null);
  const [resolution, setResolution] = useState("");
  const [busy, setBusy] = useState(false);

  async function apply() {
    if (!acting) return;
    setBusy(true);
    try {
      await api.post(`/admin/disputes/${acting.row.id}/resolve`, { status: acting.next, resolution: resolution.trim() || undefined });
      toast.success(`Dispute ${humanize(acting.next)}`);
      setActing(null);
      setResolution("");
      await list.refetch();
    } catch (err) {
      toast.error(errorMessage(err, "Could not update the dispute"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 pt-4">
      <Notice tone="info">Resolving a dispute records the decision only. Scoring corrections are made in the match&apos;s event log (void / correct), which keeps the full audit trail.</Notice>
      <QueueFilter value={status} options={["open", "under_review", "resolved", "rejected"]} onChange={setStatus} />
      {list.loading && !list.data ? (
        <ListSkeleton rows={4} />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.refetch} />
      ) : !list.data?.length ? (
        <EmptyState compact icon={Gavel} title={`No ${humanize(status).toLowerCase()} disputes`} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.data.map((d) => (
            <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium">
                  {humanize(d.category)} ·{" "}
                  <Link href={`/matches/${d.matchId}`} className="underline underline-offset-2">
                    {d.matchTitle ?? "Match"}
                  </Link>
                </div>
                <div className="text-xs text-muted-foreground">
                  Raised by {d.raisedByName} · {formatDateTime(d.createdAt)} · match {humanize(d.matchStatus)}
                  {d.resultSummary ? ` · ${d.resultSummary}` : ""}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-xs">{d.description}</p>
                {d.resolution ? <p className="mt-1 text-xs text-muted-foreground">Resolution: {d.resolution}</p> : null}
              </div>
              {status === "open" || status === "under_review" ? (
                <div className="flex gap-2">
                  {status === "open" ? (
                    <Button size="sm" variant="ghost" onClick={() => setActing({ row: d, next: "under_review" })}>
                      Take under review
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" onClick={() => setActing({ row: d, next: "rejected" })}>
                    Reject
                  </Button>
                  <Button size="sm" asChild variant="outline">
                    <Link href={`/matches/${d.matchId}/score`}>Open event log</Link>
                  </Button>
                  <Button size="sm" onClick={() => setActing({ row: d, next: "resolved" })}>
                    Resolve
                  </Button>
                </div>
              ) : (
                <Badge variant="muted">{humanize(d.status)}</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={Boolean(acting)} onOpenChange={(o) => !o && setActing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark dispute as {acting ? humanize(acting.next).toLowerCase() : ""}</DialogTitle>
            <DialogDescription>The person who raised it is notified with your resolution.</DialogDescription>
          </DialogHeader>
          <Field label="Resolution">
            <Textarea rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setActing(null)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={apply}>
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ───────────────────────────── audit log ───────────────────────────── */

interface AuditRow {
  id: number;
  actorId: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: unknown;
  afterData: unknown;
  createdAt: string;
}

function AuditTab() {
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const dAction = useDebounced(action, 300);
  const dEntity = useDebounced(entityType, 300);
  const list = useApi<AuditRow[]>("/admin/audit-logs", { query: { action: dAction || undefined, entityType: dEntity || undefined, page, pageSize: PAGE } });
  const total = pageTotal(list.meta);
  const [open, setOpen] = useState<AuditRow | null>(null);

  return (
    <div className="grid gap-4 pt-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          placeholder="Action prefix, e.g. admin.user or match.event"
          aria-label="Filter by action"
        />
        <Input
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          placeholder="Entity type, e.g. user, match, team"
          aria-label="Filter by entity type"
        />
      </div>
      {list.loading && !list.data ? (
        <ListSkeleton rows={8} />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.refetch} />
      ) : !list.data?.length ? (
        <EmptyState compact icon={ScrollText} title="No audit entries match" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Actor</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Entity</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.data.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground" title={formatDateTime(a.createdAt)}>
                    {relativeTime(a.createdAt)}
                  </td>
                  <td className="px-3 py-2">{a.actorName ?? (a.actorId ? <span className="font-mono text-xs">{a.actorId.slice(0, 8)}…</span> : "system")}</td>
                  <td className="px-3 py-2 font-mono text-xs">{a.action}</td>
                  <td className="px-3 py-2 text-xs">
                    {a.entityType}
                    {a.entityId ? <span className="font-mono text-muted-foreground"> {a.entityId.slice(0, 8)}…</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="ghost" onClick={() => setOpen(a)}>
                      Details
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > PAGE ? <Pagination page={page} pageSize={PAGE} total={total} onPage={setPage} /> : null}
      <Dialog open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-mono text-sm">{open?.action}</DialogTitle>
            <DialogDescription>
              {open ? `${open.actorName ?? "system"} · ${formatDateTime(open.createdAt)} · ${open.entityType} ${open.entityId ?? ""}` : null}
            </DialogDescription>
          </DialogHeader>
          {open ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Before</div>
                <pre className="max-h-72 overflow-auto rounded-lg bg-muted/40 p-2 text-[11px]">{JSON.stringify(open.beforeData ?? null, null, 2)}</pre>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">After</div>
                <pre className="max-h-72 overflow-auto rounded-lg bg-muted/40 p-2 text-[11px]">{JSON.stringify(open.afterData ?? null, null, 2)}</pre>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

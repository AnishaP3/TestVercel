"use client";

import { Check, Plus, Trash2, UserCheck, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useApi, useDebounced } from "@/lib/hooks";
import { humanize } from "@/lib/utils";

export interface ManagedTeam {
  teamId: string;
  name: string;
  status: string;
  seed: number | null;
  groupKey: string | null;
  paymentId: string | null;
  paymentStatus?: string | null;
  registeredByName?: string | null;
  note?: string | null;
}

interface Props {
  tournament: {
    id: string;
    status: string;
    registrationOpen: boolean;
    isPublic: boolean;
    registrationFeeMinor: number;
    groupCount: number | null;
    teams: ManagedTeam[];
    officials: { userId: string; role: string; fullName: string }[];
    venues: { id: string; name: string; city: string | null }[];
  };
  onChange: () => void;
}

const STATUSES = ["draft", "registration_open", "registration_closed", "in_progress", "completed", "cancelled"] as const;
const OFFICIAL_ROLES = ["scorer", "umpire", "referee", "volunteer"] as const;

/** Organizer console: registrations, lifecycle, officials and venues. Only rendered when `viewer.canManage`. */
export function ManagePanel({ tournament: t, onChange }: Props) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Registrations t={t} onChange={onChange} />
      <div className="grid gap-5">
        <Lifecycle t={t} onChange={onChange} />
        <Officials t={t} onChange={onChange} />
        <Venues t={t} onChange={onChange} />
      </div>
    </div>
  );
}

function Registrations({ t, onChange }: { t: Props["tournament"]; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [seeds, setSeeds] = useState<Record<string, { seed: string; groupKey: string }>>({});
  const decide = async (team: ManagedTeam, status: "approved" | "rejected" | "withdrawn") => {
    setBusy(team.teamId);
    try {
      const extra = seeds[team.teamId];
      await api.post(`/tournaments/${t.id}/teams/${team.teamId}/decision`, { status, seed: extra?.seed ? Number(extra.seed) : null, groupKey: extra?.groupKey || null });
      toast.success(`${team.name} ${status}`);
      onChange();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const groupKeys = Array.from({ length: Math.max(1, t.groupCount ?? 1) }, (_, i) => String.fromCharCode(65 + i));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <UserCheck className="size-4 text-primary" /> Team registrations
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {t.teams.length === 0 ? <EmptyState icon={UserCheck} title="No registrations yet" description="Team managers register from the tournament page while registration is open." className="py-6" /> : null}
        {t.teams.map((team) => {
          const s = seeds[team.teamId] ?? { seed: team.seed ? String(team.seed) : "", groupKey: team.groupKey ?? "" };
          return (
            <div key={team.teamId} className="rounded-lg border border-border/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link href={`/teams/${team.teamId}`} className="font-semibold hover:text-primary">
                    {team.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {team.registeredByName ? `Registered by ${team.registeredByName}` : "Registered"}
                    {team.note ? ` · “${team.note}”` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {t.registrationFeeMinor > 0 ? team.paymentStatus === "succeeded" ? <Badge variant="success">Fee paid (test)</Badge> : <Badge variant="warning">Fee {team.paymentStatus ? humanize(team.paymentStatus) : "unpaid"}</Badge> : null}
                  <StatusPill status={team.status} />
                </div>
              </div>
              <div className="mt-2 grid grid-cols-[90px_110px_1fr] items-end gap-2">
                <Field label="Seed">
                  <Input type="number" min={1} max={128} value={s.seed} onChange={(e) => setSeeds({ ...seeds, [team.teamId]: { ...s, seed: e.target.value } })} />
                </Field>
                <Field label="Group">
                  <NativeSelect value={s.groupKey} onChange={(e) => setSeeds({ ...seeds, [team.teamId]: { ...s, groupKey: e.target.value } })}>
                    <option value="">—</option>
                    {groupKeys.map((g) => (
                      <option key={g} value={g}>
                        Group {g}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {team.status !== "approved" ? (
                    <Button size="sm" loading={busy === team.teamId} onClick={() => decide(team, "approved")}>
                      <Check className="size-3.5" /> Approve
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" loading={busy === team.teamId} onClick={() => decide(team, "approved")}>
                      Save seed/group
                    </Button>
                  )}
                  {team.status !== "rejected" ? (
                    <Button size="sm" variant="ghost" loading={busy === team.teamId} onClick={() => decide(team, "rejected")}>
                      <X className="size-3.5" /> Reject
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function Lifecycle({ t, onChange }: { t: Props["tournament"]; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(t.status);
  const [registrationOpen, setRegistrationOpen] = useState(t.registrationOpen);
  const [isPublic, setIsPublic] = useState(t.isPublic);
  const dirty = status !== t.status || registrationOpen !== t.registrationOpen || isPublic !== t.isPublic;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Lifecycle & visibility</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <Field label="Status" hint="Registration → in progress once fixtures are set → completed after the final. Cancelling keeps the record but hides it from discovery.">
          <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="accent-primary" checked={registrationOpen} onChange={(e) => setRegistrationOpen(e.target.checked)} /> Registration open
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="accent-primary" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> Listed publicly
        </label>
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={!dirty}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.patch(`/tournaments/${t.id}`, { status, registrationOpen, isPublic });
                toast.success("Tournament updated");
                onChange();
              } catch (err) {
                toast.error(errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

interface OfficialRow {
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  roles: string[] | string;
  city: string | null;
  isVerified: boolean;
}

function Officials({ t, onChange }: { t: Props["tournament"]; onChange: () => void }) {
  const [role, setRole] = useState<(typeof OFFICIAL_ROLES)[number]>("scorer");
  const [city, setCity] = useState("");
  const dCity = useDebounced(city, 300);
  const [busy, setBusy] = useState<string | null>(null);
  const candidates = useApi<OfficialRow[]>("/officials", { query: { role: role === "volunteer" ? undefined : role, city: dCity || undefined, pageSize: 8 }, deps: [role, dCity] });
  const assign = async (userId: string) => {
    setBusy(userId);
    try {
      await api.post(`/tournaments/${t.id}/officials`, { userId, role });
      toast.success(`Added as ${role}`);
      onChange();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const remove = async (userId: string, r: string) => {
    setBusy(`${userId}:${r}`);
    try {
      await api.delete(`/tournaments/${t.id}/officials/${userId}/${r}`);
      onChange();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Officials</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {t.officials.length ? (
          <ul className="grid gap-1">
            {t.officials.map((o) => (
              <li key={`${o.userId}-${o.role}`} className="flex items-center justify-between rounded-md border border-border/60 px-2 py-1.5">
                <span>
                  {o.fullName} <Badge variant="muted">{humanize(o.role)}</Badge>
                </span>
                <Button size="icon" variant="ghost" aria-label="Remove official" loading={busy === `${o.userId}:${o.role}`} onClick={() => remove(o.userId, o.role)}>
                  <Trash2 className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No tournament-level officials yet. Scorers added here can be assigned to every fixture.</p>
        )}
        <div className="grid grid-cols-[130px_1fr] gap-2">
          <Field label="Role">
            <NativeSelect value={role} onChange={(e) => setRole(e.target.value as (typeof OFFICIAL_ROLES)[number])}>
              {OFFICIAL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {humanize(r)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="City filter">
            <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Any city" />
          </Field>
        </div>
        <div className="grid gap-1">
          {(candidates.data ?? []).filter((c) => !t.officials.some((o) => o.userId === c.userId && o.role === role)).map((c) => (
            <div key={c.userId} className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-2 py-1.5">
              <span className="flex items-center gap-2">
                <Avatar name={c.fullName} src={c.avatarUrl} size="sm" />
                <span>
                  {c.fullName}
                  <span className="text-xs text-muted-foreground"> · {c.city ?? "—"}</span>
                  {c.isVerified ? <Badge variant="success" className="ml-1">Verified</Badge> : null}
                </span>
              </span>
              <Button size="sm" variant="outline" loading={busy === c.userId} onClick={() => assign(c.userId)}>
                <Plus className="size-3.5" /> Add
              </Button>
            </div>
          ))}
          {candidates.data && candidates.data.length === 0 ? <p className="text-xs text-muted-foreground">No registered officials match. People accept assignments from Settings → Official profile.</p> : null}
        </div>
      </CardContent>
    </Card>
  );
}

function Venues({ t, onChange }: { t: Props["tournament"]; onChange: () => void }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 300);
  const [busy, setBusy] = useState(false);
  const results = useApi<{ id: string; name: string; city: string | null }[]>(dq.length >= 2 ? "/venues" : null, { query: { q: dq, pageSize: 6 }, deps: [dq] });
  const save = async (ids: string[]) => {
    setBusy(true);
    try {
      await api.patch(`/tournaments/${t.id}`, { venueIds: ids });
      onChange();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Venues</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {t.venues.map((v) => (
            <span key={v.id} className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2.5 py-1 text-xs">
              {v.name}
              {v.city ? ` · ${v.city}` : ""}
              <button type="button" aria-label={`Remove ${v.name}`} className="text-muted-foreground hover:text-destructive" disabled={busy} onClick={() => save(t.venues.filter((x) => x.id !== v.id).map((x) => x.id))}>
                ×
              </button>
            </span>
          ))}
          {t.venues.length === 0 ? <span className="text-xs text-muted-foreground">No venues attached — fixtures will be generated without grounds.</span> : null}
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search venues to attach…" />
        {(results.data ?? []).filter((v) => !t.venues.some((x) => x.id === v.id)).map((v) => (
          <button key={v.id} type="button" className="flex items-center justify-between rounded-md border border-border/60 px-2 py-1.5 text-left hover:bg-muted/40" disabled={busy} onClick={() => save([...t.venues.map((x) => x.id), v.id])}>
            <span>
              {v.name}
              <span className="text-xs text-muted-foreground"> · {v.city ?? "—"}</span>
            </span>
            <Plus className="size-3.5" />
          </button>
        ))}
      </CardContent>
    </Card>
  );
}

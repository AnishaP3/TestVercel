"use client";

import { Building2, Globe, MapPin, Plus, Shield, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDateTime, formatMoney, humanize } from "@/lib/utils";

interface ClubDetail {
  id: string;
  ownerId: string;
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
  canManage?: boolean;
  teams: { id: string; name: string; shortName: string | null; logoUrl: string | null; city: string | null; skillLevel: string | null }[];
  members: { userId: string; fullName: string; avatarUrl: string | null; role: string; membershipValidUntil: string | null }[];
  matches: { id: string; title: string | null; scheduledAt: string; status: string; teamAName: string; teamBName: string; resultSummary: string | null }[];
}

export default function ClubPage() {
  const { id } = useParams<{ id: string }>();
  const { user, isAdmin } = useAuth();
  const { data: c, error, loading, refetch } = useApi<ClubDetail>(`/clubs/${id}`, { deps: [user?.id] });
  if (loading && !c) return <ListSkeleton rows={4} />;
  if (error || !c) return <ErrorState error={error} onRetry={refetch} />;
  const canManage = Boolean(c.canManage || user?.id === c.ownerId || isAdmin);
  return (
    <>
      <PageHeader
        back={{ href: "/organisations?tab=clubs", label: "Clubs" }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={c.name} src={c.logoUrl} size="xl" />
            <span>
              <span className="flex items-center gap-2">
                {c.name} <DemoBadge isDemo={/\(Demo\)/.test(c.name)} /> {c.isVerified ? <Badge variant="success">Verified</Badge> : null}
              </span>
              <span className="block text-sm font-normal text-muted-foreground">
                <MapPin className="mr-1 inline size-3.5" />
                {[c.city, c.state, c.country].filter(Boolean).join(", ")}
                {c.foundedYear ? ` · est. ${c.foundedYear}` : ""}
                {c.membershipFeeMinor ? ` · membership ${formatMoney(c.membershipFeeMinor, c.currency)}/yr` : ""}
              </span>
            </span>
          </span>
        }
        actions={
          c.website ? (
            <Button asChild variant="outline">
              <a href={c.website} target="_blank" rel="noreferrer">
                <Globe className="size-4" /> Website
              </a>
            </Button>
          ) : null
        }
      />
      {c.description ? <p className="mb-5 max-w-3xl text-sm text-muted-foreground">{c.description}</p> : null}
      <Tabs defaultValue="teams">
        <TabsList>
          <TabsTrigger value="teams">Teams ({c.teams.length})</TabsTrigger>
          <TabsTrigger value="members">Members ({c.members.length})</TabsTrigger>
          <TabsTrigger value="matches">Matches</TabsTrigger>
        </TabsList>
        <TabsContent value="teams">
          {canManage ? <AttachTeam clubId={c.id} onDone={refetch} /> : null}
          {!c.teams.length ? (
            <EmptyState icon={Shield} title="No teams attached" description={canManage ? "Attach the teams this club runs." : undefined} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {c.teams.map((t) => (
                <Link key={t.id} href={`/teams/${t.id}`}>
                  <Card className="flex items-center gap-3 p-4 hover:border-primary/40">
                    <Avatar name={t.shortName ?? t.name} src={t.logoUrl} />
                    <div>
                      <div className="font-semibold">{t.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {t.city ?? "—"}
                        {t.skillLevel ? ` · ${humanize(t.skillLevel)}` : ""}
                      </div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="members">
          {canManage ? <AddMember clubId={c.id} onDone={refetch} /> : null}
          {!c.members.length ? (
            <EmptyState icon={Users} title="No members recorded" />
          ) : (
            <Card>
              <ul className="divide-y divide-border/60 text-sm">
                {c.members.map((m) => (
                  <li key={m.userId} className="flex items-center gap-3 px-4 py-2">
                    <Avatar name={m.fullName} src={m.avatarUrl} size="sm" />
                    <Link href={`/players/${m.userId}`} className="font-medium hover:text-primary">
                      {m.fullName}
                    </Link>
                    <Badge variant="muted">{humanize(m.role)}</Badge>
                    {m.membershipValidUntil ? <span className="ml-auto text-xs text-muted-foreground">valid until {m.membershipValidUntil.slice(0, 10)}</span> : null}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </TabsContent>
        <TabsContent value="matches">
          {!c.matches.length ? (
            <EmptyState icon={Building2} title="No matches yet" />
          ) : (
            <Card>
              <ul className="divide-y divide-border/60 text-sm">
                {c.matches.map((m) => (
                  <li key={m.id}>
                    <Link href={`/matches/${m.id}`} className="flex items-center justify-between px-4 py-2 hover:bg-muted/30">
                      <span>
                        <span className="font-medium">{m.title ?? `${m.teamAName} v ${m.teamBName}`}</span>
                        {m.resultSummary ? <span className="block text-xs text-muted-foreground">{m.resultSummary}</span> : null}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(m.scheduledAt)} · <StatusPill status={m.status} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}

function AttachTeam({ clubId, onDone }: { clubId: string; onDone: () => void }) {
  const { user } = useAuth();
  const teams = useApi<{ id: string; name: string }[]>("/teams", { query: { mine: true, pageSize: 50 }, deps: [user?.id] });
  const [teamId, setTeamId] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="mb-4 flex flex-wrap items-end gap-2">
      <Field label="Attach a team you manage" className="min-w-64">
        <NativeSelect value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">Select team</option>
          {(teams.data ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Button
        size="sm"
        disabled={!teamId}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api.post(`/clubs/${clubId}/teams`, { teamId });
            toast.success("Team attached");
            setTeamId("");
            onDone();
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Plus className="size-4" /> Attach
      </Button>
    </div>
  );
}

function AddMember({ clubId, onDone }: { clubId: string; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("member");
  const [busy, setBusy] = useState<string | null>(null);
  const search = useApi<{ userId: string; fullName: string; displayName: string }[]>("/players", { query: { q: q || undefined, pageSize: 8 }, deps: [q], enabled: q.length >= 2 });
  return (
    <div className="mb-4 grid gap-2 rounded-lg border border-border/70 p-3 sm:grid-cols-[1fr_160px]">
      <Input placeholder="Add member — search by name" value={q} onChange={(e) => setQ(e.target.value)} />
      <NativeSelect value={role} onChange={(e) => setRole(e.target.value)}>
        <option value="member">Member</option>
        <option value="coach">Coach</option>
        <option value="committee">Committee</option>
      </NativeSelect>
      {q.length >= 2 && search.data?.length ? (
        <ul className="sm:col-span-2 divide-y divide-border/60 rounded-lg border border-border/70 text-sm">
          {search.data.map((p) => (
            <li key={p.userId} className="flex items-center justify-between px-3 py-1.5">
              <span>{p.displayName || p.fullName}</span>
              <Button
                size="sm"
                variant="ghost"
                loading={busy === p.userId}
                onClick={async () => {
                  setBusy(p.userId);
                  try {
                    await api.post(`/clubs/${clubId}/members`, { userId: p.userId, role });
                    toast.success("Member added");
                    setQ("");
                    onDone();
                  } catch (err) {
                    toast.error(errorMessage(err));
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                Add
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

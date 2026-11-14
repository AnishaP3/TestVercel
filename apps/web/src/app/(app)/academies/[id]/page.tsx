"use client";

import { PracticeDiscipline } from "@smart-cricket/types";
import { GraduationCap, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, formatMoney, humanize, pgArray } from "@/lib/utils";

interface Program {
  id: string;
  name: string;
  description: string | null;
  discipline: string | null;
  schedule: string | null;
  capacity: number | null;
  feeMinor: number | null;
  currency: string;
  startsOn: string | null;
  endsOn: string | null;
  isActive: boolean;
  enrolled: number;
}
interface Enrolment {
  id: string;
  programId: string;
  programName: string;
  studentId: string;
  fullName?: string;
  avatarUrl?: string | null;
  status: string;
  progressNotes: { at: string; by: string; note: string }[];
  createdAt: string;
}
interface AcademyDetail {
  id: string;
  ownerId: string;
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
  programs: Program[];
  enrolments: Enrolment[];
  canManage: boolean;
}

export default function AcademyPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: a, error, loading, refetch } = useApi<AcademyDetail>(`/academies/${id}`, { deps: [user?.id] });
  const [busy, setBusy] = useState<string | null>(null);
  if (loading && !a) return <ListSkeleton rows={4} />;
  if (error || !a) return <ErrorState error={error} onRetry={refetch} />;
  const myEnrolment = (programId: string) => a.enrolments.find((e) => e.programId === programId && e.studentId === user?.id);

  const enrol = async (programId: string) => {
    if (!user) return;
    setBusy(programId);
    try {
      await api.post(`/academies/programs/${programId}/enrol`, {});
      toast.success("Enrolment requested — the academy will confirm");
      refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        back={{ href: "/organisations?tab=academies", label: "Academies" }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={a.name} src={a.logoUrl} size="xl" />
            <span>
              <span className="flex items-center gap-2">
                {a.name} <DemoBadge isDemo={/\(Demo\)/.test(a.name)} /> {a.isVerified ? <Badge variant="success">Verified</Badge> : null}
              </span>
              <span className="block text-sm font-normal text-muted-foreground">
                <MapPin className="mr-1 inline size-3.5" />
                {[a.city, a.state, a.country].filter(Boolean).join(", ")}
                {a.monthlyFeeMinor ? ` · from ${formatMoney(a.monthlyFeeMinor, a.currency)}/month` : ""}
              </span>
            </span>
          </span>
        }
        actions={a.canManage ? <NewProgramDialog academyId={a.id} onCreated={refetch} /> : null}
      />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {pgArray(a.disciplines).map((d) => (
          <Badge key={d} variant="secondary">
            {humanize(d)}
          </Badge>
        ))}
        {pgArray(a.ageCategories).map((d) => (
          <Badge key={d} variant="muted">
            {humanize(d)}
          </Badge>
        ))}
      </div>
      {a.description ? <p className="mb-5 max-w-3xl text-sm text-muted-foreground">{a.description}</p> : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div>
          <h2 className="mb-3 font-semibold">Programmes</h2>
          {!a.programs.length ? (
            <EmptyState icon={GraduationCap} title="No programmes published" description={a.canManage ? "Add your first programme." : undefined} />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {a.programs.map((p) => {
                const mine = myEnrolment(p.id);
                return (
                  <Card key={p.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold">{p.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {p.discipline ? `${humanize(p.discipline)} · ` : ""}
                          {p.schedule ?? "Schedule TBC"}
                        </div>
                      </div>
                      {!p.isActive ? <Badge variant="muted">Inactive</Badge> : null}
                    </div>
                    {p.description ? <p className="mt-2 text-sm text-muted-foreground">{p.description}</p> : null}
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {p.feeMinor ? <span className="font-mono text-primary">{formatMoney(p.feeMinor, p.currency)}</span> : <span>Free</span>}
                      {p.startsOn ? (
                        <span>
                          {formatDate(p.startsOn)}
                          {p.endsOn ? ` – ${formatDate(p.endsOn)}` : ""}
                        </span>
                      ) : null}
                      <span>
                        {p.enrolled}
                        {p.capacity ? `/${p.capacity}` : ""} enrolled
                      </span>
                    </div>
                    <div className="mt-3">
                      {!user ? (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/auth/login?next=/academies/${a.id}`}>Sign in to enrol</Link>
                        </Button>
                      ) : a.canManage ? null : mine ? (
                        <div className="flex items-center gap-2 text-xs">
                          Your enrolment: <StatusPill status={mine.status} />
                        </div>
                      ) : (
                        <Button size="sm" loading={busy === p.id} disabled={!p.isActive || Boolean(p.capacity && p.enrolled >= p.capacity)} onClick={() => enrol(p.id)}>
                          Request enrolment
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
        <div>
          {a.canManage ? (
            <Card>
              <CardHeader>
                <CardTitle>Enrolment requests ({a.enrolments.length})</CardTitle>
              </CardHeader>
              <CardContent>
                {!a.enrolments.length ? (
                  <p className="text-sm text-muted-foreground">No enrolments yet.</p>
                ) : (
                  <ul className="space-y-3 text-sm">
                    {a.enrolments.map((e) => (
                      <EnrolmentRow key={e.id} e={e} academyId={a.id} onChanged={refetch} />
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : user && a.enrolments.length ? (
            <Card>
              <CardHeader>
                <CardTitle>My enrolments</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {a.enrolments.map((e) => (
                  <div key={e.id} className="rounded-lg border border-border/70 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{e.programName}</span>
                      <StatusPill status={e.status} />
                    </div>
                    {e.progressNotes?.length ? (
                      <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                        {e.progressNotes.map((n, i) => (
                          <li key={i}>
                            <span className="text-foreground">{formatDate(n.at)}</span> — {n.note}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

function EnrolmentRow({ e, academyId, onChanged }: { e: Enrolment; academyId: string; onChanged: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (status: string) => {
    setBusy(status);
    try {
      await api.post(`/academies/programs/${e.programId}/enrolments/${e.studentId}`, { status, progressNote: note || undefined });
      toast.success("Updated");
      setNote("");
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  void academyId;
  return (
    <li className="rounded-lg border border-border/70 p-3">
      <div className="flex items-center gap-2">
        <Avatar name={e.fullName} src={e.avatarUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{e.fullName}</div>
          <div className="text-xs text-muted-foreground">{e.programName}</div>
        </div>
        <StatusPill status={e.status} />
      </div>
      <div className="mt-2 grid gap-2">
        <Input placeholder="Progress note (optional)" value={note} onChange={(ev) => setNote(ev.target.value)} />
        <div className="flex flex-wrap gap-1.5">
          {e.status === "requested" ? (
            <>
              <Button size="sm" loading={busy === "enrolled"} onClick={() => act("enrolled")}>
                Enrol
              </Button>
              <Button size="sm" variant="outline" loading={busy === "rejected"} onClick={() => act("rejected")}>
                Reject
              </Button>
            </>
          ) : e.status === "enrolled" ? (
            <>
              <Button size="sm" variant="outline" loading={busy === "enrolled"} onClick={() => act("enrolled")}>
                Add note
              </Button>
              <Button size="sm" variant="outline" loading={busy === "completed"} onClick={() => act("completed")}>
                Complete
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function NewProgramDialog({ academyId, onCreated }: { academyId: string; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [f, setF] = useState({ name: "", description: "", discipline: "", schedule: "", capacity: "", fee: "", currency: "USD", startsOn: "", endsOn: "" });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> New programme
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a programme</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Name *" error={errors.name}>
            <Input value={f.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Description">
            <Textarea rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Discipline">
              <NativeSelect value={f.discipline} onChange={(e) => set("discipline", e.target.value)}>
                <option value="">General</option>
                {PracticeDiscipline.options.map((d) => (
                  <option key={d} value={d}>
                    {humanize(d)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Schedule">
              <Input value={f.schedule} onChange={(e) => set("schedule", e.target.value)} placeholder="Tue & Thu 5–7pm" />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Capacity">
              <Input type="number" min={1} value={f.capacity} onChange={(e) => set("capacity", e.target.value)} />
            </Field>
            <Field label="Fee">
              <Input type="number" min={0} value={f.fee} onChange={(e) => set("fee", e.target.value)} />
            </Field>
            <Field label="Currency">
              <Input value={f.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts">
              <Input type="date" value={f.startsOn} onChange={(e) => set("startsOn", e.target.value)} />
            </Field>
            <Field label="Ends">
              <Input type="date" value={f.endsOn} onChange={(e) => set("endsOn", e.target.value)} />
            </Field>
          </div>
          <Button
            loading={busy}
            disabled={f.name.trim().length < 2}
            onClick={async () => {
              setBusy(true);
              setErrors({});
              try {
                await api.post(`/academies/${academyId}/programs`, { name: f.name, description: f.description || null, discipline: f.discipline || null, schedule: f.schedule || null, capacity: f.capacity ? Number(f.capacity) : null, fee: f.fee ? { amountMinor: Math.round(Number(f.fee) * 100), currency: f.currency } : null, startsOn: f.startsOn || null, endsOn: f.endsOn || null });
                toast.success("Programme added");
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
            Add programme
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

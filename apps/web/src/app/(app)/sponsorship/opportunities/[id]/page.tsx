"use client";

import { MATCH_FORMAT_LABELS } from "@smart-cricket/types";
import { Bookmark, MapPin, Package, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, formatMoney, humanize } from "@/lib/utils";
import type { Opportunity } from "../../page";

interface Proposal {
  id: string;
  sponsorUserId: string;
  packageIndex: number | null;
  amountMinor: number;
  currency: string;
  durationMonths: number | null;
  message: string;
  status: string;
  createdAt: string;
  sponsorName?: string;
  businessName?: string | null;
}

interface Detail extends Opportunity {
  ownerName: string;
  ownerAvatar: string | null;
  isDemo: boolean;
  proposals: Proposal[];
}

export default function OpportunityPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, hasRole, isAdmin } = useAuth();
  const { data: o, error, loading, refetch } = useApi<Detail>(`/sponsorship/opportunities/${id}`, { deps: [user?.id] });
  const [saving, setSaving] = useState(false);
  if (loading && !o) return <ListSkeleton rows={4} />;
  if (error || !o) return <ErrorState error={error} onRetry={refetch} />;
  const isOwner = user?.id === o.ownerId || isAdmin;
  const isSponsor = Boolean(user && hasRole("sponsor"));
  const myProposal = !isOwner ? o.proposals.find((p) => p.sponsorUserId === user?.id) : undefined;

  return (
    <>
      <PageHeader
        back={{ href: "/sponsorship", label: "Sponsorship" }}
        eyebrow={`${humanize(o.category)} opportunity`}
        title={
          <span className="flex items-center gap-2">
            {o.title} <DemoBadge isDemo={o.isDemo} /> {!o.isOpen ? <Badge variant="muted">Closed</Badge> : null}
          </span>
        }
        description={`Published by ${o.ownerName} · ${[o.city, o.country].filter(Boolean).join(", ")} · ${formatDate(o.createdAt)}`}
        actions={
          <div className="flex gap-2">
            {isSponsor && !isOwner ? (
              <Button
                variant="outline"
                loading={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const res = await api.post<{ saved: boolean }>(`/sponsorship/opportunities/${o.id}/save`, {});
                    toast.success(res.data.saved ? "Saved" : "Removed from saved");
                    refetch();
                  } catch (err) {
                    toast.error(errorMessage(err));
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <Bookmark className={`size-4 ${o.isSaved ? "fill-current text-gold" : ""}`} /> {o.isSaved ? "Saved" : "Save"}
              </Button>
            ) : null}
            {isOwner ? (
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await api.patch(`/sponsorship/opportunities/${o.id}`, { isOpen: !o.isOpen });
                    refetch();
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }}
              >
                {o.isOpen ? "Close opportunity" : "Reopen"}
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
        <div className="grid gap-5">
          <Card>
            <CardContent className="grid gap-4 p-5 text-sm">
              <p className="whitespace-pre-wrap leading-relaxed">{o.description}</p>
              <div className="grid gap-2 text-muted-foreground sm:grid-cols-2">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4" /> {[o.city, o.country].filter(Boolean).join(", ")}
                </span>
                {o.expectedAudience ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="size-4" /> ~{o.expectedAudience.toLocaleString()} expected audience
                  </span>
                ) : null}
                {o.durationMonths ? <span>Duration: {o.durationMonths} months</span> : null}
                {o.format ? <span>Format: {MATCH_FORMAT_LABELS[o.format as keyof typeof MATCH_FORMAT_LABELS] ?? o.format}</span> : null}
                {o.competitionLevel ? <span>Level: {humanize(o.competitionLevel)}</span> : null}
                {o.minBudgetMinor || o.maxBudgetMinor ? (
                  <span className="font-mono text-primary">
                    Budget {o.minBudgetMinor ? formatMoney(o.minBudgetMinor, o.currency) : ""}
                    {o.minBudgetMinor && o.maxBudgetMinor ? " – " : ""}
                    {o.maxBudgetMinor ? formatMoney(o.maxBudgetMinor, o.currency) : ""}
                  </span>
                ) : null}
              </div>
              {o.entityId ? (
                <Link href={o.category === "tournament" ? `/tournaments/${o.entityId}` : o.category === "team" ? `/teams/${o.entityId}` : o.category === "athlete" ? `/players/${o.entityId}` : o.category === "academy" ? `/academies/${o.entityId}` : "#"} className="text-primary underline">
                  View the sponsored {o.category}
                </Link>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <Package className="mr-1.5 inline size-4" /> Packages
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!o.packages.length ? (
                <p className="text-sm text-muted-foreground">No fixed packages — propose your own terms.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {o.packages.map((p, i) => (
                    <div key={i} className={`rounded-lg border p-4 ${p.tier === "title" || p.tier === "gold" ? "border-gold/40 bg-gold/5" : "border-border/70"}`}>
                      <div className="flex items-center justify-between">
                        <div className="font-semibold">{p.name}</div>
                        <Badge variant={p.tier === "title" || p.tier === "gold" ? "gold" : "muted"}>{humanize(p.tier)}</Badge>
                      </div>
                      <div className="mt-1 font-mono text-lg font-bold">{formatMoney(p.price, o.currency)}</div>
                      <div className="text-xs text-muted-foreground">{p.slots} slot(s)</div>
                      {p.benefits.length ? (
                        <ul className="mt-2 list-disc pl-4 text-sm text-muted-foreground">
                          {p.benefits.map((b, j) => (
                            <li key={j}>{b}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          {isOwner ? (
            <Card>
              <CardHeader>
                <CardTitle>Proposals received ({o.proposals.length})</CardTitle>
              </CardHeader>
              <CardContent>
                {!o.proposals.length ? (
                  <p className="text-sm text-muted-foreground">No proposals yet.</p>
                ) : (
                  <ul className="divide-y divide-border/60 text-sm">
                    {o.proposals.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                        <div>
                          <div className="font-medium">{p.businessName ?? p.sponsorName}</div>
                          <div className="text-xs text-muted-foreground">
                            {p.packageIndex !== null && o.packages[p.packageIndex] ? `${o.packages[p.packageIndex]!.name} · ` : ""}
                            {formatMoney(p.amountMinor, p.currency)}
                            {p.durationMonths ? ` · ${p.durationMonths} mo` : ""} · {formatDate(p.createdAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusPill status={p.status} />
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/sponsorship/proposals/${p.id}`}>Open</Link>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
        <div className="grid content-start gap-5">
          {!user ? (
            <Card className="p-5 text-sm">
              <p className="text-muted-foreground">Sponsors sign in to send a proposal.</p>
              <Button asChild className="mt-3 w-full">
                <Link href={`/auth/login?next=/sponsorship/opportunities/${o.id}`}>Sign in</Link>
              </Button>
            </Card>
          ) : isOwner ? (
            <Card className="p-5 text-sm text-muted-foreground">You own this opportunity. Proposals appear on the left as sponsors respond.</Card>
          ) : myProposal ? (
            <Card className="p-5 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Your proposal</span>
                <StatusPill status={myProposal.status} />
              </div>
              <p className="mt-1 text-muted-foreground">
                {formatMoney(myProposal.amountMinor, myProposal.currency)} · sent {formatDate(myProposal.createdAt)}
              </p>
              <Button asChild size="sm" className="mt-3">
                <Link href={`/sponsorship/proposals/${myProposal.id}`}>Open conversation</Link>
              </Button>
            </Card>
          ) : !isSponsor ? (
            <Card className="p-5 text-sm text-muted-foreground">Only accounts with the Sponsor role can send proposals. Add it under Settings → Roles.</Card>
          ) : !o.isOpen ? (
            <Card className="p-5 text-sm text-muted-foreground">This opportunity is closed to new proposals.</Card>
          ) : (
            <ProposalForm opp={o} onSent={(pid) => router.push(`/sponsorship/proposals/${pid}`)} />
          )}
        </div>
      </div>
    </>
  );
}

function ProposalForm({ opp, onSent }: { opp: Detail; onSent: (id: string) => void }) {
  const [pkg, setPkg] = useState<string>(opp.packages.length ? "0" : "");
  const [amount, setAmount] = useState(opp.packages[0] ? String(opp.packages[0].price / 100) : "");
  const [months, setMonths] = useState(opp.durationMonths ? String(opp.durationMonths) : "");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Send a proposal</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {opp.packages.length ? (
          <Field label="Package">
            <NativeSelect
              value={pkg}
              onChange={(e) => {
                setPkg(e.target.value);
                const p = opp.packages[Number(e.target.value)];
                if (p) setAmount(String(p.price / 100));
              }}
            >
              {opp.packages.map((p, i) => (
                <option key={i} value={i}>
                  {p.name} — {formatMoney(p.price, opp.currency)}
                </option>
              ))}
              <option value="">Custom terms</option>
            </NativeSelect>
          </Field>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Amount (${opp.currency})`} error={errors.amount}>
            <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="Duration (months)" error={errors.durationMonths}>
            <Input type="number" min={1} value={months} onChange={(e) => setMonths(e.target.value)} />
          </Field>
        </div>
        <Field label="Message * (min 10 chars)" error={errors.message}>
          <Textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Who you are, what you'd like in return, timelines" />
        </Field>
        <Button
          loading={busy}
          disabled={!amount || message.trim().length < 10}
          onClick={async () => {
            setBusy(true);
            setErrors({});
            try {
              const res = await api.post<{ id: string }>(`/sponsorship/opportunities/${opp.id}/proposals`, { packageIndex: pkg === "" ? null : Number(pkg), amount: { amountMinor: Math.round(Number(amount) * 100), currency: opp.currency }, durationMonths: months ? Number(months) : null, message: message.trim() });
              toast.success("Proposal sent");
              onSent(res.data.id);
            } catch (err) {
              if (err instanceof ApiError) setErrors(err.fieldErrors());
              toast.error(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          Send proposal
        </Button>
        <p className="text-xs text-muted-foreground">No money moves at this stage. If accepted, an agreement record is created; payments run in test mode until a provider is configured.</p>
      </CardContent>
    </Card>
  );
}

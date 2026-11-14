"use client";

import { MapPin, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/utils";
import type { Listing } from "../page";

interface Req {
  id: string;
  requesterId: string;
  type: string;
  message: string;
  startsAt: string | null;
  endsAt: string | null;
  quantity: number;
  status: string;
  createdAt: string;
  requesterName?: string;
  requesterPhone?: string | null;
}
interface Detail extends Listing {
  ownerCity: string | null;
  requests: Req[];
}

const UNIT: Record<string, string> = { flat: "", per_hour: " per hour", per_day: " per day", per_session: " per session", per_match: " per match" };

export default function ListingPage() {
  const { id } = useParams<{ id: string }>();
  const { user, isAdmin } = useAuth();
  const { data: l, error, loading, refetch } = useApi<Detail>(`/marketplace/listings/${id}`, { deps: [user?.id] });
  const [busy, setBusy] = useState<string | null>(null);
  if (loading && !l) return <ListSkeleton rows={4} />;
  if (error || !l) return <ErrorState error={error} onRetry={refetch} />;
  const isOwner = user?.id === l.ownerId || isAdmin;

  const decide = async (rid: string, status: string) => {
    setBusy(rid);
    try {
      await api.post(`/marketplace/requests/${rid}/decision`, { status });
      toast.success(`Request ${status}`);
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
        back={{ href: "/marketplace", label: "Marketplace" }}
        eyebrow={humanize(l.category)}
        title={
          <span className="flex items-center gap-2">
            {l.title} <DemoBadge isDemo={l.isDemo} /> {!l.isActive ? <Badge variant="muted">Inactive</Badge> : null}
          </span>
        }
        description={
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5" /> {l.city}, {l.country} · listed {formatDate(l.createdAt)}
          </span>
        }
        actions={
          <div className="text-right">
            <div className="font-mono text-2xl font-bold text-primary">{formatMoney(l.priceMinor, l.currency)}</div>
            <div className="text-xs text-muted-foreground">{UNIT[l.priceUnit] || "flat price"}</div>
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="grid gap-5">
          {l.photoUrls.length ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {l.photoUrls.map((u) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={u} src={u} alt="" className="aspect-video rounded-lg object-cover" />
              ))}
            </div>
          ) : null}
          <Card>
            <CardContent className="grid gap-3 p-5 text-sm">
              <p className="whitespace-pre-wrap leading-relaxed">{l.description}</p>
              <div className="flex flex-wrap gap-4 text-muted-foreground">
                {l.condition ? <span>Condition: {humanize(l.condition)}</span> : null}
                <span className="inline-flex items-center gap-2">
                  <Avatar name={l.ownerName} src={l.ownerAvatar} size="sm" /> {l.ownerName}
                  {l.ownerCity ? ` · ${l.ownerCity}` : ""}
                </span>
              </div>
            </CardContent>
          </Card>
          {isOwner ? (
            <Card>
              <CardHeader>
                <CardTitle>Requests ({l.requests.length})</CardTitle>
              </CardHeader>
              <CardContent>
                {!l.requests.length ? (
                  <p className="text-sm text-muted-foreground">No requests yet.</p>
                ) : (
                  <ul className="divide-y divide-border/60 text-sm">
                    {l.requests.map((r) => (
                      <li key={r.id} className="py-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-medium">{r.requesterName}</span> <span className="text-muted-foreground">wants to {r.type}</span>
                            {r.quantity > 1 ? <span className="text-muted-foreground"> × {r.quantity}</span> : null}
                            {r.startsAt ? (
                              <span className="text-muted-foreground">
                                {" "}
                                · {formatDateTime(r.startsAt)}
                                {r.endsAt ? ` → ${formatDateTime(r.endsAt)}` : ""}
                              </span>
                            ) : null}
                          </div>
                          <StatusPill status={r.status} />
                        </div>
                        <p className="mt-1 text-muted-foreground">{r.message}</p>
                        {r.requesterPhone && r.status === "approved" ? <p className="mt-1 text-xs">Contact: {r.requesterPhone}</p> : null}
                        {r.status === "requested" ? (
                          <div className="mt-2 flex gap-2">
                            <Button size="sm" loading={busy === r.id} onClick={() => decide(r.id, "approved")}>
                              Approve
                            </Button>
                            <Button size="sm" variant="outline" loading={busy === r.id} onClick={() => decide(r.id, "rejected")}>
                              Reject
                            </Button>
                          </div>
                        ) : r.status === "approved" ? (
                          <Button size="sm" variant="outline" className="mt-2" loading={busy === r.id} onClick={() => decide(r.id, "completed")}>
                            Mark completed
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
        <div>
          {!user ? (
            <Card className="p-5 text-sm">
              <p className="text-muted-foreground">Sign in to request this listing.</p>
              <Button asChild className="mt-3 w-full">
                <Link href={`/auth/login?next=/marketplace/${l.id}`}>Sign in</Link>
              </Button>
            </Card>
          ) : isOwner ? (
            <Card className="p-5 text-sm">
              <p className="text-muted-foreground">This is your listing.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={async () => {
                  try {
                    await api.patch(`/marketplace/listings/${l.id}`, { isActive: !l.isActive });
                    refetch();
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }}
              >
                {l.isActive ? "Deactivate" : "Reactivate"}
              </Button>
            </Card>
          ) : l.requests.length ? (
            <Card className="p-5 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Your request</span>
                <StatusPill status={l.requests[0]!.status} />
              </div>
              <p className="mt-1 text-muted-foreground">
                {humanize(l.requests[0]!.type)} · {formatDate(l.requests[0]!.createdAt)}
              </p>
              {l.requests[0]!.status === "requested" || l.requests[0]!.status === "approved" ? (
                <Button size="sm" variant="ghost" className="mt-3" loading={busy === l.requests[0]!.id} onClick={() => decide(l.requests[0]!.id, "cancelled")}>
                  Cancel request
                </Button>
              ) : null}
            </Card>
          ) : !l.isActive ? (
            <Card className="p-5 text-sm text-muted-foreground">This listing is inactive.</Card>
          ) : (
            <RequestForm listing={l} onSent={refetch} />
          )}
        </div>
      </div>
    </>
  );
}

function RequestForm({ listing, onSent }: { listing: Detail; onSent: () => void }) {
  const isService = ["coaching_services", "scoring_services", "umpiring_services", "photography", "videography", "cricket_nets", "bowling_machines"].includes(listing.category);
  const [f, setF] = useState({ type: isService ? "book" : listing.category === "used_equipment" ? "buy" : listing.category === "equipment_lending" ? "borrow" : "rent", message: "", startsAt: "", endsAt: "", quantity: "1" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <ShoppingBag className="mr-1.5 inline size-4" /> Send a request
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Field label="I'd like to">
          <NativeSelect value={f.type} onChange={(e) => set("type", e.target.value)}>
            {["rent", "borrow", "buy", "book", "enquire"].map((t) => (
              <option key={t} value={t}>
                {humanize(t)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {f.type !== "buy" && f.type !== "enquire" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" error={errors.startsAt}>
              <Input type="datetime-local" value={f.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
            </Field>
            <Field label="To" error={errors.endsAt}>
              <Input type="datetime-local" value={f.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
            </Field>
          </div>
        ) : null}
        <Field label="Quantity">
          <Input type="number" min={1} max={100} value={f.quantity} onChange={(e) => set("quantity", e.target.value)} />
        </Field>
        <Field label="Message *" error={errors.message}>
          <Textarea rows={3} value={f.message} onChange={(e) => set("message", e.target.value)} placeholder="When, where, anything the owner should know" />
        </Field>
        <Button
          loading={busy}
          disabled={!f.message.trim()}
          onClick={async () => {
            setBusy(true);
            setErrors({});
            try {
              await api.post(`/marketplace/listings/${listing.id}/requests`, { type: f.type, message: f.message.trim(), startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : null, endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null, quantity: Number(f.quantity) || 1 });
              toast.success("Request sent to the owner");
              onSent();
            } catch (err) {
              if (err instanceof ApiError) setErrors(err.fieldErrors());
              toast.error(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          Send request
        </Button>
        <p className="text-xs text-muted-foreground">The owner approves or rejects. Payment and hand-over are arranged between you; any in-platform payment runs in test mode until a provider is configured.</p>
      </CardContent>
    </Card>
  );
}

"use client";

import { Car, CalendarDays, ChevronLeft, ChevronRight, Lightbulb, MapPin, Package, Shirt, Star, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AvailabilityEditor, VenueForm, venueToForm } from "@/components/forms/venue-form";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/utils";
import type { VenueListItem } from "../page";

interface VenueDetail extends VenueListItem {
  postalCode: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  availability: { id: string; dayOfWeek: number; startTime: string; endTime: string; priceOverrideMinor: number | null }[];
  blackouts: { blackoutDate: string; reason: string | null }[];
  canManage?: boolean;
  updatedAt?: string;
  upcomingBookings: { id: string; startsAt: string; endsAt: string; status: string; purpose: string | null }[];
  reviews: { id: string; rating: number; comment: string | null; createdAt: string; reviewerName: string }[];
  matches: { id: string; title: string | null; scheduledAt: string; status: string; teamAName: string; teamBName: string }[];
}

interface CalendarDay {
  date: string;
  open: boolean;
  slots: { start: string; end: string }[];
  bookings: { startsAt: string; endsAt: string; status: string }[];
}

interface Booking {
  id: string;
  startsAt: string;
  endsAt: string;
  status: string;
  purpose: string | null;
  participants: number | null;
  quotedPriceMinor: number | null;
  currency: string;
  providerNote: string | null;
  requesterName?: string;
  requesterPhone?: string | null;
  teamName?: string | null;
  createdAt: string;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function VenueDetailPage() {
  const { id } = useParams<{ id: string }>();
  const initialTab = useSearchParams().get("tab") ?? "book";
  const { user } = useAuth();
  const venue = useApi<VenueDetail>(`/venues/${id}`, { deps: [user?.id] });
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const calendar = useApi<{ month: string; days: CalendarDay[] }>(`/venues/${id}/calendar`, { query: { month }, deps: [month] });
  const isProvider = Boolean(user && venue.data && (venue.data.canManage || user.id === venue.data.providerId));
  const bookings = useApi<Booking[]>(isProvider ? `/venues/${id}/bookings` : null, { deps: [isProvider] });

  if (venue.loading && !venue.data) return <ListSkeleton rows={5} />;
  if (venue.error || !venue.data) return <ErrorState error={venue.error} onRetry={venue.refetch} />;
  const v = venue.data;

  return (
    <>
      <PageHeader
        back={{ href: "/venues", label: "Venues" }}
        eyebrow={`${humanize(v.groundType)} · ${humanize(v.pitchType)} pitch`}
        title={
          <span className="flex items-center gap-2">
            {v.name} <DemoBadge isDemo={v.isDemo} />
            {v.isVerified ? <Badge variant="success">Verified venue</Badge> : null}
          </span>
        }
        description={
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5" /> {v.address}, {[v.city, v.state, v.country].filter(Boolean).join(", ")} · listed by {v.providerName}
          </span>
        }
        actions={
          <div className="text-right">
            <div className="font-mono text-2xl font-bold text-primary">
              {formatMoney(v.hourlyPriceMinor, v.currency)}
              <span className="text-sm font-normal text-muted-foreground">/hour</span>
            </div>
            <div className="text-xs text-muted-foreground">
              <Star className={`inline size-3.5 ${v.ratingCount ? "fill-gold text-gold" : ""}`} /> {v.ratingCount ? `${Number(v.ratingAvg).toFixed(1)} · ${v.ratingCount} reviews` : "No reviews yet"}
            </div>
          </div>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        {[
          [Lightbulb, "Floodlights", v.hasLighting],
          [Car, "Parking", v.hasParking],
          [Shirt, "Changing rooms", v.hasChangingRooms],
          [Package, "Equipment", v.hasEquipment],
        ].map(([Icon, label, on]) => {
          const I = Icon as typeof Lightbulb;
          return (
            <div key={String(label)} className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${on ? "border-primary/40 bg-primary/5" : "border-border/60 text-muted-foreground line-through"}`}>
              <I className="size-4" /> {label as string}
            </div>
          );
        })}
      </div>

      <Tabs defaultValue={initialTab}>
        <TabsList>
          <TabsTrigger value="book">Availability &amp; booking</TabsTrigger>
          <TabsTrigger value="about">About</TabsTrigger>
          <TabsTrigger value="reviews">Reviews ({v.reviews.length})</TabsTrigger>
          {isProvider ? <TabsTrigger value="manage">Booking requests{bookings.data ? ` (${bookings.data.filter((b) => b.status === "requested").length})` : ""}</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="book">
          <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>
                  <CalendarDays className="mr-1.5 inline size-4" />
                  {new Date(`${month}-15`).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                </CardTitle>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {calendar.loading && !calendar.data ? (
                  <ListSkeleton rows={4} />
                ) : calendar.error ? (
                  <ErrorState error={calendar.error} onRetry={calendar.refetch} />
                ) : (
                  <MonthGrid days={calendar.data?.days ?? []} month={month} />
                )}
                <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2.5 rounded-sm bg-primary/60" /> Open
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2.5 rounded-sm bg-gold/70" /> Has bookings
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2.5 rounded-sm bg-muted" /> Closed / blackout
                  </span>
                </div>
                <div className="mt-4 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                  {v.availability.length ? (
                    v.availability.map((a) => (
                      <div key={a.id}>
                        <span className="inline-block w-9 font-medium text-foreground">{DAYS[a.dayOfWeek]}</span> {a.startTime.slice(0, 5)} – {a.endTime.slice(0, 5)}
                        {a.priceOverrideMinor ? ` · ${formatMoney(a.priceOverrideMinor, v.currency)}/hr` : ""}
                      </div>
                    ))
                  ) : (
                    <div>No weekly hours published — contact the provider.</div>
                  )}
                </div>
              </CardContent>
            </Card>
            <BookingForm venue={v} onBooked={() => calendar.refetch()} />
          </div>
        </TabsContent>

        <TabsContent value="about">
          <Card>
            <CardContent className="grid gap-4 p-5 text-sm">
              <p className="leading-relaxed">{v.description ?? "No description provided."}</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <Info label="Capacity" value={v.capacity ? `${v.capacity} people` : "—"} />
                <Info label="Equipment" value={v.hasEquipment ? v.equipmentDetails ?? "Available" : "Bring your own"} />
                <Info label="Provider" value={v.providerName} />
              </div>
              {v.matches.length ? (
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Matches at this venue</div>
                  <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
                    {v.matches.map((m) => (
                      <li key={m.id}>
                        <Link href={`/matches/${m.id}`} className="flex items-center justify-between px-3 py-2 hover:bg-muted/30">
                          <span>{m.title ?? `${m.teamAName} v ${m.teamBName}`}</span>
                          <span className="text-xs text-muted-foreground">
                            {formatDateTime(m.scheduledAt)} · <StatusPill status={m.status} />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reviews">
          <Reviews venue={v} onChanged={venue.refetch} />
        </TabsContent>

        {isProvider ? (
          <TabsContent value="manage">
            <div className="grid gap-5">
              <section>
                <h2 className="mb-2 text-base font-semibold">Booking requests</h2>
                <ProviderBookings venueId={v.id} bookings={bookings} />
              </section>
              <Card>
                <CardHeader>
                  <CardTitle>Opening hours &amp; blackout dates</CardTitle>
                </CardHeader>
                <CardContent>
                  <AvailabilityEditor
                    key={`${v.availability.length}-${v.blackouts.length}`}
                    venueId={v.id}
                    currency={v.currency}
                    initialSlots={v.availability.map((a) => ({ dayOfWeek: a.dayOfWeek, startTime: a.startTime, endTime: a.endTime, priceOverride: a.priceOverrideMinor == null ? null : { amountMinor: a.priceOverrideMinor, currency: v.currency } }))}
                    initialBlackouts={v.blackouts.map((b) => b.blackoutDate.slice(0, 10))}
                    onSaved={() => {
                      venue.refetch();
                      calendar.refetch();
                    }}
                  />
                </CardContent>
              </Card>
              <details className="rounded-xl border border-border/60 p-4">
                <summary className="cursor-pointer text-base font-semibold">Edit listing details</summary>
                <div className="mt-4">
                  <VenueForm key={v.updatedAt ?? v.id} venueId={v.id} initial={venueToForm(v)} onSaved={() => venue.refetch()} />
                </div>
              </details>
            </div>
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 font-medium">{value}</div>
    </div>
  );
}

function shiftMonth(m: string, delta: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y!, mo! - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function MonthGrid({ days, month }: { days: CalendarDay[]; month: string }) {
  const first = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  const cells = useMemo(() => [...Array<null>(first).fill(null), ...days], [first, days]);
  return (
    <div className="grid grid-cols-7 gap-1 text-center text-xs">
      {DAYS.map((d) => (
        <div key={d} className="py-1 font-semibold text-muted-foreground">
          {d}
        </div>
      ))}
      {cells.map((d, i) =>
        d === null ? (
          <div key={`pad-${i}`} />
        ) : (
          <div key={d.date} title={d.open ? `${d.slots.map((s) => `${s.start.slice(0, 5)}–${s.end.slice(0, 5)}`).join(", ")}${d.bookings.length ? ` · ${d.bookings.length} booking(s)` : ""}` : "Closed"} className={`rounded-md py-2 ${!d.open ? "bg-muted/60 text-muted-foreground" : d.bookings.some((b) => b.status === "approved") ? "bg-gold/70 text-black" : "bg-primary/60 text-black"}`}>
            {Number(d.date.slice(8, 10))}
          </div>
        ),
      )}
    </div>
  );
}

function BookingForm({ venue, onBooked }: { venue: VenueDetail; onBooked: () => void }) {
  const { user } = useAuth();
  const [f, setF] = useState({ date: "", start: "10:00", hours: "3", purpose: "match", note: "", attendees: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Booking | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const hours = Number(f.hours) || 0;
  const estimate = hours * venue.hourlyPriceMinor;

  if (!user)
    return (
      <Card className="h-fit">
        <CardContent className="p-5 text-sm">
          <p className="text-muted-foreground">Sign in to request a booking. The provider confirms availability and price; payments are in test mode.</p>
          <Button asChild className="mt-3 w-full">
            <Link href={`/auth/login?next=/venues/${venue.id}`}>Sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );

  if (done)
    return (
      <Card className="h-fit border-primary/40">
        <CardContent className="grid gap-2 p-5 text-sm">
          <div className="font-semibold">Booking requested</div>
          <p className="text-muted-foreground">
            {formatDateTime(done.startsAt)} → {formatDateTime(done.endsAt)}. Status: <StatusPill status={done.status} />. The provider has been notified and will approve or decline; you&apos;ll get a notification either way.
          </p>
          <Button variant="outline" size="sm" onClick={() => setDone(null)}>
            Request another slot
          </Button>
        </CardContent>
      </Card>
    );

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Request a booking</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Field label="Date" error={errors.startsAt}>
          <Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start time">
            <Input type="time" value={f.start} onChange={(e) => set("start", e.target.value)} />
          </Field>
          <Field label="Hours" error={errors.endsAt}>
            <Input type="number" min={1} max={12} step={0.5} value={f.hours} onChange={(e) => set("hours", e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Purpose">
            <NativeSelect value={f.purpose} onChange={(e) => set("purpose", e.target.value)}>
              {["match", "practice", "tournament", "event", "other"].map((p) => (
                <option key={p} value={p}>
                  {humanize(p)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Attendees" error={errors.expectedAttendees}>
            <Input type="number" min={1} value={f.attendees} onChange={(e) => set("attendees", e.target.value)} placeholder="approx." />
          </Field>
        </div>
        <Field label="Note to provider">
          <Textarea rows={2} value={f.note} onChange={(e) => set("note", e.target.value)} placeholder="Team name, need nets/lights, etc." />
        </Field>
        <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Estimated price</span>
          <span className="font-mono font-semibold">{hours > 0 ? formatMoney(estimate, venue.currency) : "—"}</span>
        </div>
        <p className="text-xs text-muted-foreground">Estimate only — the provider confirms the quote on approval. No charge is made at request time; payments run in test mode until a provider is configured.</p>
        <Button
          loading={busy}
          disabled={!f.date || hours <= 0}
          onClick={async () => {
            setBusy(true);
            setErrors({});
            try {
              const startsAt = new Date(`${f.date}T${f.start}:00`);
              const endsAt = new Date(startsAt.getTime() + hours * 3600_000);
              const res = await api.post<Booking>(`/venues/${venue.id}/bookings`, { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), purpose: f.purpose, note: f.note || undefined, expectedAttendees: f.attendees ? Number(f.attendees) : undefined });
              setDone(res.data);
              toast.success("Booking request sent");
              onBooked();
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
      </CardContent>
    </Card>
  );
}

function Reviews({ venue, onChanged }: { venue: VenueDetail; onChanged: () => void }) {
  const { user } = useAuth();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div>
        {!venue.reviews.length ? (
          <EmptyState icon={Star} title="No reviews yet" description="Reviews can be left after a completed booking at this venue." />
        ) : (
          <ul className="space-y-3">
            {venue.reviews.map((r) => (
              <Card key={r.id} className="p-4 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{r.reviewerName}</span>
                  <span className="text-gold">{"★".repeat(r.rating)}</span>
                </div>
                {r.comment ? <p className="mt-1 text-muted-foreground">{r.comment}</p> : null}
                <div className="mt-1 text-xs text-muted-foreground">{formatDate(r.createdAt)}</div>
              </Card>
            ))}
          </ul>
        )}
      </div>
      {user ? (
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Leave a review</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} aria-label={`${n} stars`} onClick={() => setRating(n)}>
                  <Star className={`size-6 ${n <= rating ? "fill-gold text-gold" : "text-muted-foreground"}`} />
                </button>
              ))}
            </div>
            <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="How was the pitch, facilities, host?" />
            <Button
              size="sm"
              disabled={!rating}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api.post(`/venues/${venue.id}/reviews`, { rating, comment: comment || undefined });
                  toast.success("Review posted");
                  setRating(0);
                  setComment("");
                  onChanged();
                } catch (err) {
                  toast.error(errorMessage(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Post review
            </Button>
            <p className="text-xs text-muted-foreground">Only users with a completed booking here can review — the API enforces this.</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function ProviderBookings({ venueId, bookings }: { venueId: string; bookings: ReturnType<typeof useApi<Booking[]>> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const decide = async (b: Booking, status: "approved" | "rejected") => {
    setBusy(b.id);
    try {
      await api.post(`/venues/${venueId}/bookings/${b.id}/decision`, { status, providerNote: notes[b.id] || undefined });
      toast.success(status === "approved" ? "Booking approved" : "Booking rejected");
      bookings.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  if (bookings.loading && !bookings.data) return <ListSkeleton rows={3} />;
  if (bookings.error) return <ErrorState error={bookings.error} onRetry={bookings.refetch} />;
  if (!bookings.data?.length) return <EmptyState icon={Users} title="No booking requests yet" />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {bookings.data.map((b) => (
        <Card key={b.id} className="p-4 text-sm">
          <div className="flex items-center justify-between">
            <div className="font-semibold">
              {formatDateTime(b.startsAt)} → {new Date(b.endsAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
            </div>
            <StatusPill status={b.status} />
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {b.requesterName}
            {b.teamName ? ` · ${b.teamName}` : ""} · {humanize(b.purpose)}
            {b.participants ? ` · ${b.participants} people` : ""}
            {b.quotedPriceMinor != null ? ` · quote ${formatMoney(b.quotedPriceMinor, b.currency)}` : ""}
          </div>
          {b.providerNote ? <p className="mt-1 text-xs">Note: {b.providerNote}</p> : null}
          {b.status === "requested" ? (
            <div className="mt-3 grid gap-2">
              <Input placeholder="Note to requester (optional)" value={notes[b.id] ?? ""} onChange={(e) => setNotes({ ...notes, [b.id]: e.target.value })} />
              <div className="flex gap-2">
                <Button size="sm" loading={busy === b.id} onClick={() => decide(b, "approved")}>
                  Approve
                </Button>
                <Button size="sm" variant="outline" loading={busy === b.id} onClick={() => decide(b, "rejected")}>
                  Reject
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      ))}
    </div>
  );
}
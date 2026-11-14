"use client";

import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PayButton } from "@/components/payments/pay-button";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDateTime, formatMoney, humanize } from "@/lib/utils";

interface Booking {
  id: string;
  venueId: string;
  providerId: string;
  venueName: string;
  venueCity: string | null;
  venueAddress: string | null;
  startsAt: string;
  endsAt: string;
  purpose: string | null;
  status: string;
  quotedPriceMinor: number | null;
  currency: string;
  providerNote: string | null;
  createdAt: string;
}

export default function MyBookingsPage() {
  const { user, loading: authLoading } = useAuth();
  const { data, error, loading, refetch } = useApi<Booking[]>(user ? "/bookings/mine" : null, { deps: [user?.id] });
  const [busy, setBusy] = useState<string | null>(null);
  if (!authLoading && !user)
    return (
      <EmptyState
        icon={CalendarDays}
        title="Sign in to see your bookings"
        action={
          <Button asChild>
            <Link href="/auth/login?next=/venues/bookings">Sign in</Link>
          </Button>
        }
      />
    );
  return (
    <>
      <PageHeader back={{ href: "/venues", label: "Venues" }} title="My venue bookings" description="Requests you've made. Providers approve or reject; approved slots block the venue calendar." />
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={CalendarDays} title="No bookings yet" action={<Button asChild><Link href="/venues">Find a venue</Link></Button>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((b) => (
            <Card key={b.id} className="p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link href={`/venues/${b.venueId}`} className="font-semibold hover:text-primary">
                    {b.venueName}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {b.venueAddress}
                    {b.venueCity ? `, ${b.venueCity}` : ""}
                  </div>
                </div>
                <StatusPill status={b.status} />
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {formatDateTime(b.startsAt)} → {new Date(b.endsAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })} · {humanize(b.purpose)}
                {b.quotedPriceMinor != null ? ` · ${formatMoney(b.quotedPriceMinor, b.currency)}` : ""}
              </div>
              {b.providerNote ? <p className="mt-1 text-xs">Provider: {b.providerNote}</p> : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {b.status === "approved" && b.quotedPriceMinor != null ? <PayButton category="venue_booking" referenceType="venue_booking" referenceId={b.id} amountMinor={b.quotedPriceMinor} currency={b.currency} payeeUserId={b.providerId} description={`Venue booking — ${b.venueName}`} /> : null}
                {b.status === "requested" || b.status === "approved" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  loading={busy === b.id}
                  onClick={async () => {
                    setBusy(b.id);
                    try {
                      await api.post(`/bookings/${b.id}/cancel`, {});
                      toast.success("Booking cancelled");
                      refetch();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  Cancel booking
                </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

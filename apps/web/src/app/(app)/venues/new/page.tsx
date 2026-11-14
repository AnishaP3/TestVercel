"use client";

import { Building2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { VenueForm } from "@/components/forms/venue-form";
import { EmptyState, ListSkeleton, PageHeader, TestModeBanner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/context";

const LISTING_ROLES = ["venue_provider", "club_association", "tournament_organizer"] as const;

export default function NewVenuePage() {
  const router = useRouter();
  const { user, loading, hasRole, isAdmin } = useAuth();

  if (loading) return <ListSkeleton rows={4} />;
  if (!user) {
    return (
      <EmptyState
        icon={Building2}
        title="Sign in to list a venue"
        description="Venue providers, clubs and tournament organisers can publish grounds, nets and indoor arenas for teams to book."
        action={
          <Button asChild>
            <Link href="/auth/login?next=/venues/new">Sign in</Link>
          </Button>
        }
      />
    );
  }
  if (!isAdmin && !hasRole(...LISTING_ROLES)) {
    return (
      <EmptyState
        icon={Building2}
        title="Venue listing needs a provider role"
        description="Add the Venue provider, Club/association or Tournament organiser role to your account to publish a venue."
        action={
          <Button asChild variant="outline">
            <Link href="/settings?tab=roles">Manage roles</Link>
          </Button>
        }
      />
    );
  }

  return (
    <>
      <PageHeader back={{ href: "/venues", label: "Venues" }} eyebrow="Venue marketplace" title="List a venue" description="Teams request bookings against your opening hours; you approve or decline each request. Set weekly hours and blackout dates after publishing." />
      <TestModeBanner>Payments run in test mode — booking requests are recorded and quoted, but no card is charged until a payment provider is configured and verified.</TestModeBanner>
      <div className="mt-5 max-w-3xl">
        <VenueForm onSaved={(v) => router.push(`/venues/${v.id}?tab=manage`)} />
      </div>
    </>
  );
}

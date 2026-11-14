"use client";

import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDateTime, humanize, relativeTime } from "@/lib/utils";

interface Row {
  id: string;
  listingId: string;
  listingTitle?: string;
  title?: string;
  type: string;
  message: string;
  startsAt: string | null;
  endsAt: string | null;
  quantity: number;
  status: string;
  createdAt: string;
  ownerName?: string;
}

export default function MyMarketplaceRequestsPage() {
  const { user, loading: authLoading } = useAuth();
  const { data, error, loading, refetch } = useApi<Row[]>(user ? "/marketplace/requests/mine" : null, { deps: [user?.id] });
  if (!authLoading && !user)
    return (
      <EmptyState
        icon={ShoppingBag}
        title="Sign in to see your requests"
        action={
          <Button asChild>
            <Link href="/auth/login?next=/marketplace/requests">Sign in</Link>
          </Button>
        }
      />
    );
  return (
    <>
      <PageHeader back={{ href: "/marketplace", label: "Marketplace" }} title="My marketplace requests" />
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={ShoppingBag} title="No requests yet" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((r) => (
            <Link key={r.id} href={`/marketplace/${r.listingId}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{r.listingTitle ?? r.title ?? "Listing"}</div>
                    <div className="text-xs text-muted-foreground">
                      {humanize(r.type)}
                      {r.quantity > 1 ? ` × ${r.quantity}` : ""}
                      {r.startsAt ? ` · ${formatDateTime(r.startsAt)}` : ""}
                      {r.ownerName ? ` · ${r.ownerName}` : ""}
                    </div>
                  </div>
                  <StatusPill status={r.status} />
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{r.message}</p>
                <div className="mt-2 text-xs text-muted-foreground">{relativeTime(r.createdAt)}</div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

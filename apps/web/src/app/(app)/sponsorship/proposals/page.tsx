"use client";

import { Handshake } from "lucide-react";
import Link from "next/link";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatMoney, humanize, relativeTime } from "@/lib/utils";

export interface ProposalRow {
  id: string;
  opportunityId: string;
  opportunityTitle: string;
  category: string;
  ownerId: string;
  ownerName: string;
  sponsorUserId: string;
  sponsorName: string;
  businessName: string | null;
  amountMinor: number;
  currency: string;
  durationMonths: number | null;
  status: string;
  hasAgreement: boolean;
  createdAt: string;
  updatedAt: string;
}

export default function ProposalsPage() {
  const { user, loading: authLoading } = useAuth();
  const { data, error, loading, refetch } = useApi<ProposalRow[]>(user ? "/sponsorship/proposals" : null, { deps: [user?.id] });
  if (!authLoading && !user)
    return (
      <EmptyState
        icon={Handshake}
        title="Sign in to see proposals"
        action={
          <Button asChild>
            <Link href="/auth/login?next=/sponsorship/proposals">Sign in</Link>
          </Button>
        }
      />
    );
  return (
    <>
      <PageHeader back={{ href: "/sponsorship", label: "Sponsorship" }} title="Proposals" description="Proposals you've sent as a sponsor and proposals received on opportunities you own." />
      {loading && !data ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Handshake} title="No proposals yet" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((p) => {
            const sent = p.sponsorUserId === user?.id;
            return (
              <Link key={p.id} href={`/sponsorship/proposals/${p.id}`}>
                <Card className="h-full p-4 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs text-muted-foreground">
                        {sent ? "Sent" : "Received"} · {humanize(p.category)}
                      </div>
                      <div className="font-semibold">{p.opportunityTitle}</div>
                      <div className="text-xs text-muted-foreground">{sent ? `To ${p.ownerName}` : `From ${p.businessName ?? p.sponsorName}`}</div>
                    </div>
                    <StatusPill status={p.status} />
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-mono text-sm font-semibold text-primary">{formatMoney(p.amountMinor, p.currency)}</span>
                    {p.durationMonths ? <span>· {p.durationMonths} mo</span> : null}
                    {p.hasAgreement ? <Badge variant="success">Agreement</Badge> : null}
                    <span className="ml-auto">{relativeTime(p.updatedAt)}</span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

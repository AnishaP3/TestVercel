"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/misc";
import { ErrorState, ListSkeleton } from "@/components/shared/states";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { api, errorMessage } from "@/lib/api";
import { humanize, relativeTime } from "@/lib/utils";

interface InvitationPreview {
  id: string;
  status: string;
  role: string;
  expiresAt: string;
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  city: string | null;
  country: string;
  invitedByName: string;
}

export default function InvitationPage() {
  const { token } = useParams<{ token: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();
  const inv = useApi<InvitationPreview>(`/invitations/${token}`, { token: null });
  const [busy, setBusy] = React.useState(false);

  const respond = async (decision: "accepted" | "declined") => {
    if (!inv.data) return;
    setBusy(true);
    try {
      await api.post(`/invitations/${inv.data.id}/respond`, { decision, token });
      toast.success(decision === "accepted" ? `Welcome to ${inv.data.teamName}` : "Invitation declined");
      router.push(decision === "accepted" ? `/teams/${inv.data.teamId}` : "/dashboard");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (inv.error) return <ErrorState title="Invitation not found" message="This link is invalid or has been revoked." />;
  if (!inv.data || loading) return <ListSkeleton rows={3} />;
  const i = inv.data;
  const expired = new Date(i.expiresAt) < new Date();
  const here = `/invitations/${token}`;

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 p-6 text-center">
          <Avatar name={i.teamName} src={i.logoUrl} size="xl" />
          <div>
            <p className="text-sm text-muted-foreground">{i.invitedByName} invited you to join</p>
            <h1 className="text-2xl font-bold">{i.teamName}</h1>
            <p className="text-sm text-muted-foreground">
              {[i.city, i.country].filter(Boolean).join(", ")} · as {humanize(i.role)}
            </p>
          </div>
          <Badge variant={i.status === "pending" && !expired ? "warning" : "muted"}>{expired && i.status === "pending" ? "Expired" : humanize(i.status)}</Badge>
          {i.status === "pending" && !expired ? (
            user ? (
              <div className="flex gap-2">
                <Button onClick={() => respond("accepted")} loading={busy}>
                  Accept and join
                </Button>
                <Button variant="outline" onClick={() => respond("declined")} disabled={busy}>
                  Decline
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <p className="text-sm text-muted-foreground">Sign in or create an account to accept.</p>
                <div className="flex gap-2">
                  <Button asChild>
                    <Link href={`/auth/register?next=${encodeURIComponent(here)}`}>Create account</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={`/auth/login?next=${encodeURIComponent(here)}`}>Sign in</Link>
                  </Button>
                </div>
              </div>
            )
          ) : (
            <Button asChild variant="secondary">
              <Link href={`/teams/${i.teamId}`}>View team</Link>
            </Button>
          )}
          <p className="text-xs text-muted-foreground">{expired ? "This invitation expired" : "Expires"} {relativeTime(i.expiresAt)}.</p>
        </CardContent>
      </Card>
    </div>
  );
}

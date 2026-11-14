"use client";

import { FileSignature, Send } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState, ListSkeleton, PageHeader, StatusPill } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDate, formatMoney, humanize, relativeTime } from "@/lib/utils";

interface Detail {
  id: string;
  opportunityId: string;
  opportunityTitle?: string;
  ownerId?: string;
  sponsorUserId: string;
  packageIndex: number | null;
  packageName?: string | null;
  amountMinor: number;
  currency: string;
  durationMonths: number | null;
  message: string;
  status: string;
  decisionNote: string | null;
  createdAt: string;
  messages: { id: string; senderId: string; senderName: string; body: string; createdAt: string }[];
  agreement: { startsOn: string; endsOn: string; amountMinor: number; currency: string; deliverables: string[]; status: string } | null;
}

export default function ProposalPage() {
  const { id } = useParams<{ id: string }>();
  const { user, isAdmin } = useAuth();
  const { data: p, error, loading, refetch } = useApi<Detail>(user ? `/sponsorship/proposals/${id}` : null, { deps: [user?.id] });
  const [busy, setBusy] = useState<string | null>(null);
  const [body, setBody] = useState("");
  if (loading && !p) return <ListSkeleton rows={4} />;
  if (error || !p) return <ErrorState error={error} onRetry={refetch} />;
  const isSponsor = user?.id === p.sponsorUserId;
  const isOwner = !isSponsor && (user?.id === p.ownerId || isAdmin);
  const open = !["accepted", "declined", "withdrawn"].includes(p.status);

  const decide = async (status: string) => {
    setBusy(status);
    try {
      await api.post(`/sponsorship/proposals/${p.id}/decision`, { status });
      toast.success(`Proposal ${humanize(status).toLowerCase()}`);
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
        back={{ href: "/sponsorship/proposals", label: "Proposals" }}
        title={
          <span className="flex items-center gap-2">
            Proposal · {formatMoney(p.amountMinor, p.currency)} <StatusPill status={p.status} />
          </span>
        }
        description={
          <span>
            For{" "}
            <Link href={`/sponsorship/opportunities/${p.opportunityId}`} className="text-primary underline">
              {p.opportunityTitle ?? "opportunity"}
            </Link>
            {p.packageName ? ` · ${p.packageName}` : ""}
            {p.durationMonths ? ` · ${p.durationMonths} months` : ""} · sent {formatDate(p.createdAt)}
          </span>
        }
        actions={
          open ? (
            <div className="flex flex-wrap gap-2">
              {isSponsor ? (
                <Button size="sm" variant="outline" loading={busy === "withdrawn"} onClick={() => decide("withdrawn")}>
                  Withdraw
                </Button>
              ) : isOwner ? (
                <>
                  {p.status === "submitted" ? (
                    <Button size="sm" variant="outline" loading={busy === "under_review"} onClick={() => decide("under_review")}>
                      Mark under review
                    </Button>
                  ) : null}
                  {p.status !== "negotiating" ? (
                    <Button size="sm" variant="outline" loading={busy === "negotiating"} onClick={() => decide("negotiating")}>
                      Negotiate
                    </Button>
                  ) : null}
                  <Button size="sm" loading={busy === "accepted"} onClick={() => decide("accepted")}>
                    Accept
                  </Button>
                  <Button size="sm" variant="ghost" loading={busy === "declined"} onClick={() => decide("declined")}>
                    Decline
                  </Button>
                </>
              ) : null}
            </div>
          ) : null
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="grid gap-5">
          <Card>
            <CardContent className="p-5 text-sm">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Proposal message</div>
              <p className="whitespace-pre-wrap leading-relaxed">{p.message}</p>
              {p.decisionNote ? <p className="mt-3 rounded-lg bg-muted/40 p-3 text-xs">Decision note: {p.decisionNote}</p> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Messages</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              <div className="max-h-96 space-y-2 overflow-auto scrollbar-thin">
                {p.messages.length ? (
                  p.messages.map((m) => (
                    <div key={m.id} className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.senderId === user?.id ? "ml-auto bg-primary/15" : "bg-muted/50"}`}>
                      <div className="text-[10px] text-muted-foreground">
                        {m.senderName} · {relativeTime(m.createdAt)}
                      </div>
                      <div className="whitespace-pre-wrap">{m.body}</div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">No messages yet — negotiate terms here.</p>
                )}
              </div>
              <div className="flex gap-2">
                <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message" />
                <Button
                  size="icon"
                  disabled={!body.trim()}
                  loading={busy === "msg"}
                  onClick={async () => {
                    setBusy("msg");
                    try {
                      await api.post(`/sponsorship/proposals/${p.id}/messages`, { body: body.trim() });
                      setBody("");
                      refetch();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  <Send className="size-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>
              <FileSignature className="mr-1.5 inline size-4" /> Agreement
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {p.agreement ? (
              <div className="grid gap-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <StatusPill status={p.agreement.status} />
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount</span>
                  <span className="font-mono font-semibold">{formatMoney(p.agreement.amountMinor, p.agreement.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Period</span>
                  <span>
                    {formatDate(p.agreement.startsOn)} – {formatDate(p.agreement.endsOn)}
                  </span>
                </div>
                {p.agreement.deliverables.length ? (
                  <div>
                    <div className="text-muted-foreground">Deliverables</div>
                    <ul className="list-disc pl-4">
                      {p.agreement.deliverables.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <p className="text-xs text-muted-foreground">Payment for sponsorship agreements is tracked under Payments (test mode until a provider is configured).</p>
              </div>
            ) : (
              <p className="text-muted-foreground">An agreement record is created automatically when the owner accepts the proposal.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

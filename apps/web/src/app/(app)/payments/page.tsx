"use client";

import { CreditCard, FlaskConical } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, StatusPill, TestModeBanner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { formatDateTime, formatMoney, humanize } from "@/lib/utils";

interface Payment {
  id: string;
  payerId: string;
  payeeId: string | null;
  payerName: string;
  payeeName: string | null;
  category: string;
  amountMinor: number;
  currency: string;
  status: string;
  mode: string;
  provider: string | null;
  providerReference: string | null;
  referenceType: string;
  referenceId: string;
  description: string | null;
  refundReason: string | null;
  createdAt: string;
}

interface Config {
  provider: string;
  mode: string;
  liveChargesEnabled: boolean;
  cashWagering: boolean;
  note: string;
}

export default function PaymentsPage() {
  const { user, loading: authLoading } = useAuth();
  const config = useApi<Config>("/payments/config");
  const payments = useApi<Payment[]>(user ? "/payments" : null, { deps: [user?.id] });
  const [busy, setBusy] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState<Record<string, string>>({});

  if (!authLoading && !user)
    return (
      <EmptyState
        icon={CreditCard}
        title="Sign in to see payments"
        action={
          <Button asChild>
            <Link href="/auth/login?next=/payments">Sign in</Link>
          </Button>
        }
      />
    );

  const act = async (id: string, path: string, body: unknown, ok: string) => {
    setBusy(id);
    try {
      await api.post(`/payments/${id}/${path}`, body);
      toast.success(ok);
      payments.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader title="Payments" description="Tournament fees, venue bookings, analyst services and sponsorship amounts tracked in one ledger with a full status history." />
      <div className="mb-5">
        <TestModeBanner>
          {config.data ? (
            <>
              Provider: <span className="font-mono">{config.data.provider}</span> · mode <span className="font-mono">{config.data.mode}</span> · live charges {config.data.liveChargesEnabled ? "enabled" : "disabled"}. {config.data.note} Cash wagering is not supported anywhere on the platform.
            </>
          ) : (
            "Checking payment configuration…"
          )}
        </TestModeBanner>
      </div>
      {payments.loading && !payments.data ? (
        <ListSkeleton rows={4} />
      ) : payments.error ? (
        <ErrorState error={payments.error} onRetry={payments.refetch} />
      ) : !payments.data?.length ? (
        <EmptyState icon={CreditCard} title="No payments yet" description="Payment requests appear here when you register for a paid tournament, get a booking approved, or accept a sponsorship." />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>What</TableHead>
                <TableHead>Parties</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.data.map((p) => {
                const payer = p.payerId === user?.id;
                return (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(p.createdAt)}</TableCell>
                    <TableCell>
                      <div className="font-medium">{humanize(p.category)}</div>
                      <div className="text-xs text-muted-foreground">{p.description ?? `${humanize(p.referenceType)} ${p.referenceId.slice(0, 8)}`}</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {payer ? "You" : p.payerName} → {p.payeeId === user?.id ? "You" : p.payeeName ?? "Platform"}
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold">{formatMoney(p.amountMinor, p.currency)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <StatusPill status={p.status} />
                        {p.mode === "test" ? <FlaskConical className="size-3.5 text-gold" aria-label="Test mode" /> : null}
                      </div>
                      {p.providerReference ? <div className="font-mono text-[10px] text-muted-foreground">{p.providerReference}</div> : null}
                    </TableCell>
                    <TableCell className="text-right">
                      {payer && p.mode === "test" && (p.status === "requested" || p.status === "pending") ? (
                        <Button size="sm" variant="outline" loading={busy === p.id} onClick={() => act(p.id, "test-complete", {}, "Test payment simulated — no money moved")}>
                          Simulate test payment
                        </Button>
                      ) : payer && p.status === "succeeded" ? (
                        <div className="flex items-center justify-end gap-1">
                          <Input className="h-8 w-40 text-xs" placeholder="Refund reason" value={refundReason[p.id] ?? ""} onChange={(e) => setRefundReason({ ...refundReason, [p.id]: e.target.value })} />
                          <Button size="sm" variant="ghost" disabled={(refundReason[p.id] ?? "").trim().length < 3} loading={busy === p.id} onClick={() => act(p.id, "refund-request", { reason: refundReason[p.id] }, "Refund requested — an administrator will review")}>
                            Request refund
                          </Button>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}

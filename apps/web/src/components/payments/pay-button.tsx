"use client";

import { CreditCard } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { formatMoney } from "@/lib/utils";

interface PaymentRow {
  id: string;
  referenceType: string;
  referenceId: string;
  status: string;
}

/**
 * Creates a payment request for a reference (booking, tournament registration, …) and sends the payer to the
 * ledger, where the test-mode "simulate" action lives. Nothing here charges a card: payments stay in test mode
 * until a provider is configured and verified (see GET /payments/config).
 */
export function PayButton({ category, referenceType, referenceId, amountMinor, currency, payeeUserId, description, size = "sm" }: { category: string; referenceType: string; referenceId: string; amountMinor: number; currency: string; payeeUserId?: string | null; description?: string; size?: "sm" | "default" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const mine = useApi<PaymentRow[]>("/payments");
  const existing = mine.data?.find((p) => p.referenceType === referenceType && p.referenceId === referenceId && p.status !== "cancelled" && p.status !== "failed");

  if (amountMinor <= 0) return null;
  if (existing) {
    return (
      <Button size={size} variant="outline" onClick={() => router.push("/payments")}>
        <CreditCard className="size-3.5" /> {existing.status === "succeeded" ? "Paid (test)" : `Payment ${existing.status.replace(/_/g, " ")} — view`}
      </Button>
    );
  }
  return (
    <Button
      size={size}
      variant="secondary"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api.post("/payments", { category, referenceType, referenceId, amount: { amountMinor, currency }, payeeUserId: payeeUserId ?? null, description });
          toast.success("Payment request created (test mode)");
          router.push("/payments");
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <CreditCard className="size-3.5" /> Pay {formatMoney(amountMinor, currency)} · test mode
    </Button>
  );
}

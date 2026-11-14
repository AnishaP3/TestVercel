"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, MailWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/shared/states";
import { useAuth } from "@/lib/auth/context";
import { errorMessage } from "@/lib/api";

function VerifyInner() {
  const { client, refresh, user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const [state, setState] = React.useState<"pending" | "ok" | "error">(token ? "pending" : "error");
  const [message, setMessage] = React.useState<string | null>(token ? null : "This verification link is missing its token.");
  const [devLink, setDevLink] = React.useState<string | null>(null);
  const [resending, setResending] = React.useState(false);

  React.useEffect(() => {
    if (!token) return;
    let cancelled = false;
    client
      .verifyEmail(token)
      .then(async () => {
        await refresh();
        if (!cancelled) setState("ok");
      })
      .catch((err) => {
        if (!cancelled) {
          setState("error");
          setMessage(errorMessage(err, "The link is invalid or has expired."));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, client, refresh]);

  const resend = async () => {
    setResending(true);
    try {
      const r = await client.resendVerification();
      if (r.alreadyVerified) setState("ok");
      else if (r.devVerificationUrl) setDevLink(r.devVerificationUrl);
      setMessage(r.alreadyVerified ? null : "A new verification link has been issued.");
    } catch (err) {
      setMessage(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  if (state === "pending") return <p className="text-sm text-muted-foreground">Verifying your e-mail…</p>;
  if (state === "ok")
    return (
      <div className="flex flex-col items-start gap-4">
        <CheckCircle2 className="size-8 text-primary" />
        <h1 className="text-2xl font-bold">E-mail verified</h1>
        <p className="text-sm text-muted-foreground">Your address is confirmed. Finish your profile to get the most from SMART CRICKET.</p>
        <Button onClick={() => router.push(user?.onboardingCompleted ? "/dashboard" : "/onboarding")}>Continue</Button>
      </div>
    );
  return (
    <div className="flex flex-col items-start gap-4">
      <MailWarning className="size-8 text-amber-300" />
      <h1 className="text-2xl font-bold">We could not verify that link</h1>
      <p className="text-sm text-muted-foreground">{message}</p>
      {user ? (
        <Button variant="secondary" onClick={resend} loading={resending}>
          Send a new verification link
        </Button>
      ) : (
        <Button asChild variant="secondary">
          <Link href="/auth/login">Sign in to request a new link</Link>
        </Button>
      )}
      {devLink ? (
        <Notice tone="warning" title="Development provider — no e-mail was sent">
          <Button asChild size="sm" variant="secondary" className="mt-1">
            <Link href={devLink.replace(/^https?:\/\/[^/]+/, "")}>Open verification link</Link>
          </Button>
        </Notice>
      ) : null}
    </div>
  );
}

export default function VerifyPage() {
  return (
    <React.Suspense fallback={null}>
      <VerifyInner />
    </React.Suspense>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Notice } from "@/components/shared/states";
import { useAuth } from "@/lib/auth/context";
import { errorMessage } from "@/lib/api";

export default function ForgotPasswordPage() {
  const { client } = useAuth();
  const [email, setEmail] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [result, setResult] = React.useState<{ accepted: boolean; devResetUrl?: string; note?: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    try {
      setResult(await client.forgotPassword(email.trim().toLowerCase()));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold">Reset your password</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter the e-mail you registered with. If an account exists we will send a reset link.</p>
      </div>
      {result ? (
        <>
          <Notice tone="success" title="Request received">If that address is registered, a reset link is on its way. The link expires in one hour.</Notice>
          {result.devResetUrl ? (
            <Notice tone="warning" title="Development provider — no e-mail was sent">
              <Button asChild size="sm" variant="secondary" className="mt-1">
                <Link href={result.devResetUrl.replace(/^https?:\/\/[^/]+/, "")}>Open reset link</Link>
              </Button>
            </Notice>
          ) : null}
        </>
      ) : (
        <>
          <Field label="E-mail">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </Field>
          <Button type="submit" size="lg" loading={pending}>
            Send reset link
          </Button>
        </>
      )}
      <Link href="/auth/login" className="text-center text-sm text-muted-foreground hover:text-foreground">
        Back to sign in
      </Link>
    </form>
  );
}

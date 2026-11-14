"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/context";

/** Supabase e-mail links land here; the client library picks the session up from the URL hash. */
export default function AuthCallbackPage() {
  const { client, refresh } = useAuth();
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let tries = 0;
    const tick = async () => {
      const token = await client.getToken();
      if (token) {
        await client.syncProfile().catch(() => {});
        const user = await refresh();
        router.replace(user && !user.onboardingCompleted ? "/onboarding" : "/dashboard");
        return;
      }
      if (++tries > 20) {
        setError("No session was found in this link. Try signing in.");
        return;
      }
      setTimeout(tick, 250);
    };
    void tick();
  }, [client, refresh, router]);
  return <p className="text-sm text-muted-foreground">{error ?? "Completing sign-in…"}</p>;
}

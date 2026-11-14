"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronRight, Shield, Trophy, Users } from "lucide-react";
import type { SelfAssignableRole } from "@smart-cricket/types";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Notice } from "@/components/shared/states";
import { PlayerProfileForm } from "@/components/forms/player-profile-form";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/components/shell/nav";
import { useAuth } from "@/lib/auth/context";
import { api, errorMessage } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const ROLES = Object.keys(ROLE_DESCRIPTIONS) as SelfAssignableRole[];
type Step = "roles" | "profile" | "finish";

export default function OnboardingPage() {
  const { user, loading, refresh } = useAuth();
  const router = useRouter();
  const profile = useApi<{ id: string } | null>(user ? "/players/me/profile" : null);
  const [step, setStep] = React.useState<Step>("roles");
  const [roles, setRoles] = React.useState<SelfAssignableRole[] | null>(null);
  const [saving, setSaving] = React.useState(false);
  const selected = roles ?? ((user?.roles.filter((r) => r !== "administrator") as SelfAssignableRole[]) ?? []);
  const isPlayer = selected.includes("player");

  const saveRoles = async () => {
    if (selected.length === 0) return toast.error("Choose at least one role");
    setSaving(true);
    try {
      await api.post("/auth/roles", { roles: selected });
      await refresh();
      setStep(isPlayer ? "profile" : "finish");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const finish = async () => {
    setSaving(true);
    try {
      await api.post("/auth/onboarding/complete", {});
      await refresh();
      toast.success("You're all set");
      router.push("/dashboard");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !user) return <div className="p-10 text-sm text-muted-foreground">Loading…</div>;

  const steps: { id: Step; label: string }[] = [
    { id: "roles", label: "Your roles" },
    ...(isPlayer ? [{ id: "profile" as const, label: "Player profile" }] : []),
    { id: "finish", label: "Get started" },
  ];

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-8">
      <div className="flex items-center justify-between">
        <Logo />
        <Button variant="ghost" size="sm" onClick={finish} disabled={saving}>
          Skip for now
        </Button>
      </div>
      <ol className="flex items-center gap-2 text-sm">
        {steps.map((s, i) => {
          const done = steps.findIndex((x) => x.id === step) > i;
          const active = s.id === step;
          return (
            <li key={s.id} className="flex items-center gap-2">
              <span className={cn("flex size-6 items-center justify-center rounded-full text-xs font-bold", active ? "bg-primary text-primary-foreground" : done ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground")}>{done ? <Check className="size-3.5" /> : i + 1}</span>
              <span className={cn(active ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
              {i < steps.length - 1 ? <ChevronRight className="size-4 text-muted-foreground" /> : null}
            </li>
          );
        })}
      </ol>

      {step === "roles" ? (
        <section className="flex flex-col gap-5">
          <div>
            <h1 className="text-2xl font-bold">Welcome, {user.fullName.split(" ")[0]}. How do you take part in cricket?</h1>
            <p className="mt-1 text-sm text-muted-foreground">Your roles shape your dashboard and what you can create. Administrator access is granted by the platform team only.</p>
          </div>
          {!user.emailVerified ? (
            <Notice tone="warning" title="E-mail not verified yet">
              Some actions (creating tournaments, booking venues) require a verified e-mail. Use the link we sent you, or request a new one from <Link href="/auth/verify" className="underline">the verification page</Link>.
            </Notice>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            {ROLES.map((role) => {
              const on = selected.includes(role);
              return (
                <button key={role} type="button" aria-pressed={on} onClick={() => setRoles(on ? selected.filter((r) => r !== role) : [...selected, role])} className={cn("flex items-start gap-3 rounded-lg border p-3 text-left transition-colors", on ? "border-primary/60 bg-primary/10" : "border-border hover:bg-accent/60")}>
                  <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{on ? <Check className="size-3" /> : null}</span>
                  <span>
                    <span className="block text-sm font-medium">{ROLE_LABELS[role]}</span>
                    <span className="block text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <Button size="lg" className="self-start" onClick={saveRoles} loading={saving}>
            Continue
          </Button>
        </section>
      ) : null}

      {step === "profile" ? (
        <section className="flex flex-col gap-5">
          <div>
            <h1 className="text-2xl font-bold">Your player profile</h1>
            <p className="mt-1 text-sm text-muted-foreground">This is what captains, recruiters and analysts see. Your statistics will build automatically from scored matches.</p>
          </div>
          {profile.loading ? <p className="text-sm text-muted-foreground">Loading…</p> : <PlayerProfileForm initial={(profile.data as never) ?? undefined} submitLabel="Save and continue" onSaved={() => setStep("finish")} />}
          <Button variant="ghost" size="sm" className="self-start" onClick={() => setStep("finish")}>
            Do this later
          </Button>
        </section>
      ) : null}

      {step === "finish" ? (
        <section className="flex flex-col gap-5">
          <div>
            <h1 className="text-2xl font-bold">You&apos;re ready</h1>
            <p className="mt-1 text-sm text-muted-foreground">Here is where most people go next.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { href: "/teams/new", icon: Users, title: "Create a team", body: "Build a squad, invite players, assign captain and vice-captain." },
              { href: "/matches/new", icon: Shield, title: "Set up a match", body: "Choose teams and format, pick the XI, then score ball by ball." },
              { href: "/tournaments", icon: Trophy, title: "Explore tournaments", body: "Find competitions near you and register your team." },
            ].map((c) => (
              <Card key={c.href} className="transition-colors hover:border-primary/40">
                <CardContent className="flex flex-col gap-2 p-4">
                  <c.icon className="size-5 text-primary" />
                  <p className="font-semibold">{c.title}</p>
                  <p className="text-xs text-muted-foreground">{c.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <Button size="lg" className="self-start" onClick={finish} loading={saving}>
            Go to my dashboard
          </Button>
        </section>
      ) : null}
    </div>
  );
}

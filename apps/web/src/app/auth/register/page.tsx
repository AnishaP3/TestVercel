"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { RegisterInput, type SelfAssignableRole } from "@smart-cricket/types";

type RegisterForm = z.input<typeof RegisterInput>;
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/misc";
import { Notice } from "@/components/shared/states";
import { LocationPicker } from "@/components/forms/location-picker";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/components/shell/nav";
import { useAuth } from "@/lib/auth/context";
import { errorMessage, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ProductTerms } from "./../../(app)/terms/page";
import { PrivacyPolicy } from "./../../(app)/privacy/page";

const ROLES = Object.keys(ROLE_DESCRIPTIONS) as SelfAssignableRole[];
const LANGUAGES = [
  ["en", "English"],
  ["hi", "Hindi"],
  ["ur", "Urdu"],
  ["bn", "Bengali"],
  ["ta", "Tamil"],
  ["fr", "French"],
  ["es", "Spanish"],
  ["af", "Afrikaans"],
  ["si", "Sinhala"],
  ["ne", "Nepali"],
];

export default function RegisterPage() {
  const { client, refresh } = useAuth();
  const router = useRouter();
  const [devLink, setDevLink] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const form = useForm<RegisterForm, unknown, RegisterInput>({
    resolver: zodResolver(RegisterInput),
    defaultValues: { fullName: "", email: "", password: "", phone: "", country: "", countryCode: "", state: null, stateCode: null, city: null, language: "en", roles: ["player"], acceptTerms: undefined as unknown as true },
  });
  const roles = form.watch("roles");

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const result = await client.signUp(values);
      if (result.devVerificationUrl) setDevLink(result.devVerificationUrl);
      setDone(true);
      if (result.signedIn) {
        await refresh();
        toast.success("Account created");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        for (const [k, msg] of Object.entries(err.fieldErrors())) form.setError(k as keyof RegisterForm, { message: msg });
      }
      toast.error(errorMessage(err, "Registration failed"));
    }
  });

  if (done) {
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-bold">Check your e-mail</h1>
          <p className="mt-1 text-sm text-muted-foreground">We sent a verification link to {form.getValues("email")}. Verify your address to unlock everything; you can start your profile in the meantime.</p>
        </div>
        {devLink ? (
          <Notice tone="warning" title="Development provider — no e-mail was sent">
            This instance runs the local development authentication provider, so the verification link is shown here instead of being e-mailed:
            <div className="mt-2">
              <Button asChild size="sm" variant="secondary">
                <Link href={devLink.replace(/^https?:\/\/[^/]+/, "")}>Open verification link</Link>
              </Button>
            </div>
          </Notice>
        ) : null}
        <Button onClick={() => router.push("/onboarding")}>Continue to onboarding</Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <div>
        <h1 className="text-2xl font-bold">Create your account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Already registered?{" "}
          <Link href="/auth/login" className="text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" required error={form.formState.errors.fullName?.message} className="sm:col-span-2">
          <Input autoComplete="name" {...form.register("fullName")} aria-invalid={Boolean(form.formState.errors.fullName)} />
        </Field>
        <Field label="E-mail" required error={form.formState.errors.email?.message}>
          <Input type="email" autoComplete="email" {...form.register("email")} aria-invalid={Boolean(form.formState.errors.email)} />
        </Field>
        <Field label="Mobile number" required error={form.formState.errors.phone?.message} hint="Include the country code">
          <Input type="tel" autoComplete="tel" placeholder="+1 780 555 0100" {...form.register("phone")} aria-invalid={Boolean(form.formState.errors.phone)} />
        </Field>
        <Field label="Password" required error={form.formState.errors.password?.message} hint="At least 8 characters with a letter and a number" className="sm:col-span-2">
          <Input type="password" autoComplete="new-password" {...form.register("password")} aria-invalid={Boolean(form.formState.errors.password)} />
        </Field>
      </div>

      <Controller
        control={form.control}
        name="countryCode"
        render={() => (
          <LocationPicker
            required
            value={{ country: form.watch("country") ?? "", countryCode: form.watch("countryCode") ?? "", state: form.watch("state") ?? null, stateCode: form.watch("stateCode") ?? null, city: form.watch("city") ?? null }}
            onChange={(v) => {
              form.setValue("country", v.country, { shouldValidate: true });
              form.setValue("countryCode", v.countryCode, { shouldValidate: true });
              form.setValue("state", v.state);
              form.setValue("stateCode", v.stateCode);
              form.setValue("city", v.city);
            }}
            errors={Object.fromEntries(
              Object.entries({ country: form.formState.errors.country?.message ?? form.formState.errors.countryCode?.message, city: form.formState.errors.city?.message }).filter((e): e is [string, string] => typeof e[1] === "string"),
            )}
          />
        )}
      />

      <Field label="Preferred language" error={form.formState.errors.language?.message}>
        <select className="flex h-10 w-full rounded-lg border border-input bg-background/60 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40 [&>option]:bg-popover" {...form.register("language")}>
          {LANGUAGES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="How do you take part in cricket?" required error={form.formState.errors.roles?.message} hint="Pick every role that applies — you can add more later.">
        <div className="grid gap-2 sm:grid-cols-2">
          {ROLES.map((role) => {
            const checked = roles.includes(role);
            return (
              <button
                key={role}
                type="button"
                onClick={() => form.setValue("roles", checked ? roles.filter((r) => r !== role) : [...roles, role], { shouldValidate: true })}
                className={cn("flex items-start gap-3 rounded-lg border p-3 text-left transition-colors", checked ? "border-primary/60 bg-primary/10" : "border-border hover:bg-accent/60")}
                aria-pressed={checked}
              >
                <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border", checked ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{checked ? "✓" : ""}</span>
                <span>
                  <span className="block text-sm font-medium">{ROLE_LABELS[role]}</span>
                  <span className="block text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Field>


      <Field label="" error={form.formState.errors.acceptTerms?.message}>
        <label className="flex items-start gap-3 text-sm text-muted-foreground">
          <Controller
            control={form.control}
            name="acceptTerms"
            render={({ field }) => (
              <Checkbox
                checked={Boolean(field.value)}
                onCheckedChange={(v) => field.onChange(v === true ? true : undefined)}
                className="mt-0.5"
              />
            )}
          />
          <span>
            I accept the{' '}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setShowTerms(true);
              }}
              className="text-primary underline hover:opacity-80"
            >
              terms of use
            </button>{' '}
            and {' '}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setShowPrivacy(true);
              }}
              className="text-primary underline hover:opacity-80"
            >
              privacy policy
            </button>{' '}
            , and I understand that statistics are only marked verified by authorised officials.
          </span>
        </label>
      </Field>

      <ProductTerms isOpen={showTerms} onClose={() => setShowTerms(false)} />
      <PrivacyPolicy isOpen={showPrivacy} onClose={() => setShowPrivacy(false)} />


      <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
        Create account
      </Button>
    </form>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { LoginInput } from "@smart-cricket/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Notice } from "@/components/shared/states";
import { useAuth } from "@/lib/auth/context";
import { errorMessage } from "@/lib/api";
import { AUTH_PROVIDER } from "@/lib/auth/provider";

function LoginForm() {
  const { client, refresh } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/dashboard";
  const form = useForm<LoginInput>({ resolver: zodResolver(LoginInput), defaultValues: { email: "", password: "" } });

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await client.signIn(values.email, values.password);
      const user = await refresh();
      toast.success(`Welcome back${user ? `, ${user.fullName.split(" ")[0]}` : ""}`);
      router.push(user && !user.onboardingCompleted ? "/onboarding" : next);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Sign-in failed"));
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <div>
        <h1 className="text-2xl font-bold">Sign in</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          New to SMART CRICKET?{" "}
          <Link href="/auth/register" className="text-primary hover:underline">
            Create an account
          </Link>
        </p>
      </div>
      <Field label="E-mail" error={form.formState.errors.email?.message}>
        <Input type="email" autoComplete="email" autoFocus {...form.register("email")} />
      </Field>
      <Field label="Password" error={form.formState.errors.password?.message}>
        <Input type="password" autoComplete="current-password" {...form.register("password")} />
      </Field>
      <div className="flex items-center justify-between text-sm">
        <Link href="/auth/forgot-password" className="text-muted-foreground hover:text-foreground">
          Forgot your password?
        </Link>
      </div>
      <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
        Sign in
      </Button>
      {AUTH_PROVIDER === "local" ? (
        <Notice tone="info" title="Local development instance">
          Demo accounts (password <code className="font-mono">DemoPass123!</code>): <code className="font-mono">demo.arjun@smartcricket.demo</code> (captain), <code className="font-mono">demo.admin@smartcricket.demo</code> (administrator). Demo rows are labelled “Demo” everywhere.
        </Notice>
      ) : null}
    </form>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={null}>
      <LoginForm />
    </React.Suspense>
  );
}

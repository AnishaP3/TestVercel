"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { CreateTeamInput, MATCH_FORMAT_LABELS, MatchFormat, SkillLevel } from "@smart-cricket/types";
import { Button } from "@/components/ui/button";
import { Input, Textarea, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/misc";
import { LocationPicker, EMPTY_LOCATION, type LocationValue } from "@/components/forms/location-picker";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { TeamCard } from "@/lib/types";
import { humanize } from "@/lib/utils";

type FormValues = z.input<typeof CreateTeamInput>;

export function TeamForm({ team, onSaved }: { team?: TeamCard | null; onSaved: (team: TeamCard) => void }) {
  const [location, setLocation] = React.useState<LocationValue>(team ? { country: team.country, countryCode: team.countryCode ?? "", state: team.state, stateCode: null, city: team.city } : EMPTY_LOCATION);
  const form = useForm<FormValues, unknown, CreateTeamInput>({
    resolver: zodResolver(CreateTeamInput),
    defaultValues: {
      name: team?.name ?? "",
      shortName: team?.shortName ?? undefined,
      logoUrl: team?.logoUrl ?? null,
      description: team?.description ?? "",
      country: team?.country ?? "",
      countryCode: team?.countryCode ?? undefined,
      state: team?.state ?? null,
      city: team?.city ?? null,
      homeGroundName: team?.homeGroundName ?? "",
      preferredFormat: (team?.preferredFormat as MatchFormat) ?? "t20",
      skillLevel: (team?.skillLevel as SkillLevel) ?? "club",
      isRecruiting: team?.isRecruiting ?? false,
      primaryColor: team?.primaryColor ?? null,
    },
  });

  React.useEffect(() => {
    form.setValue("country", location.country, { shouldValidate: form.formState.isSubmitted });
    form.setValue("countryCode", location.countryCode || undefined);
    form.setValue("state", location.state);
    form.setValue("city", location.city);
  }, [location, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    const payload = { ...values, shortName: values.shortName || undefined, description: values.description || null, homeGroundName: values.homeGroundName || null, logoUrl: values.logoUrl || null, primaryColor: values.primaryColor || null };
    try {
      const res = team ? await api.patch<TeamCard>(`/teams/${team.id}`, payload) : await api.post<TeamCard>("/teams", payload);
      toast.success(team ? "Team updated" : "Team created");
      onSaved(res.data);
    } catch (err) {
      if (err instanceof ApiError) for (const [k, msg] of Object.entries(err.fieldErrors())) form.setError(k as keyof FormValues, { message: msg });
      toast.error(errorMessage(err, "Could not save team"));
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Team name" required error={form.formState.errors.name?.message} className="sm:col-span-2">
          <Input {...form.register("name")} placeholder="e.g. Riverside Rangers CC" />
        </Field>
        <Field label="Short name" hint="2–6 letters, shown on scoreboards" error={form.formState.errors.shortName?.message}>
          <Input {...form.register("shortName", { setValueAs: (v) => (v ? String(v).toUpperCase() : undefined) })} placeholder="RRCC" maxLength={6} className="uppercase" />
        </Field>
        <Field label="About the team" error={form.formState.errors.description?.message} className="sm:col-span-3">
          <Textarea rows={3} {...form.register("description")} placeholder="Who you are, when you play, what you're looking for." />
        </Field>
      </div>

      <LocationPicker value={location} onChange={setLocation} errors={form.formState.errors.country?.message ? { country: form.formState.errors.country.message } : {}} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Home ground" error={form.formState.errors.homeGroundName?.message}>
          <Input {...form.register("homeGroundName")} placeholder="Ground name (optional)" />
        </Field>
        <Field label="Preferred format" required>
          <NativeSelect {...form.register("preferredFormat")}>
            {MatchFormat.options.map((f) => (
              <option key={f} value={f}>
                {MATCH_FORMAT_LABELS[f]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Skill level" required>
          <NativeSelect {...form.register("skillLevel")}>
            {SkillLevel.options.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Logo URL" hint="Image link (uploads arrive with storage configuration)" error={form.formState.errors.logoUrl?.message}>
          <Input {...form.register("logoUrl", { setValueAs: (v) => (v ? v : null) })} placeholder="https://…" />
        </Field>
        <Field label="Primary colour" error={form.formState.errors.primaryColor?.message}>
          <div className="flex items-center gap-2">
            <input type="color" className="h-10 w-12 cursor-pointer rounded-lg border border-input bg-transparent" value={form.watch("primaryColor") ?? "#22c55e"} onChange={(e) => form.setValue("primaryColor", e.target.value)} aria-label="Pick team colour" />
            <Input value={form.watch("primaryColor") ?? ""} onChange={(e) => form.setValue("primaryColor", e.target.value || null)} placeholder="#22c55e" />
          </div>
        </Field>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
          <span>
            <span className="block font-medium">Open to new players</span>
            <span className="block text-xs text-muted-foreground">Shows a “Recruiting” badge and accepts join requests</span>
          </span>
          <Switch checked={form.watch("isRecruiting")} onCheckedChange={(v) => form.setValue("isRecruiting", v)} />
        </label>
      </div>

      <Button type="submit" size="lg" className="self-start" loading={form.formState.isSubmitting}>
        {team ? "Save changes" : "Create team"}
      </Button>
    </form>
  );
}

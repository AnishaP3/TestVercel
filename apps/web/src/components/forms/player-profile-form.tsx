"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { PlayerProfileInput, MatchFormat, BattingStyle, BowlingStyle, PlayingRole, AgeCategory, SkillLevel, Availability } from "@smart-cricket/types";
import { Button } from "@/components/ui/button";
import { Input, Textarea, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/misc";
import { api, errorMessage, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { cn, humanize } from "@/lib/utils";

export const FORMAT_LABELS: Record<MatchFormat, string> = { t10: "T10", t20: "T20", odi: "One-day (50 ov)", test: "Multi-day", the_hundred: "The Hundred", custom: "Custom / SMART FORMATS" };

type FormValues = z.input<typeof PlayerProfileInput>;

export function PlayerProfileForm({ initial, onSaved, submitLabel = "Save profile" }: { initial?: Partial<FormValues> | null; onSaved?: (profile: unknown) => void; submitLabel?: string }) {
  const { user } = useAuth();
  const form = useForm<FormValues, unknown, PlayerProfileInput>({
    resolver: zodResolver(PlayerProfileInput),
    defaultValues: {
      displayName: initial?.displayName ?? user?.fullName ?? "",
      bio: initial?.bio ?? "",
      photoUrl: initial?.photoUrl ?? null,
      ageCategory: initial?.ageCategory ?? "open",
      preferredFormats: initial?.preferredFormats ?? ["t20"],
      availability: initial?.availability ?? "flexible",
      skillLevel: initial?.skillLevel ?? "club",
      battingStyle: initial?.battingStyle ?? "right_hand",
      bowlingStyle: initial?.bowlingStyle ?? "none",
      primaryRole: initial?.primaryRole ?? "batter",
      secondaryRole: initial?.secondaryRole ?? null,
      canKeepWicket: initial?.canKeepWicket ?? false,
      clubAffiliations: initial?.clubAffiliations ?? [],
      previousTeams: initial?.previousTeams ?? [],
      isSearchable: initial?.isSearchable ?? true,
      isOpenToRecruitment: initial?.isOpenToRecruitment ?? false,
      sponsorshipInterests: initial?.sponsorshipInterests ?? "",
      highlightVideoUrls: initial?.highlightVideoUrls ?? [],
    },
  });
  const formats = form.watch("preferredFormats");

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await api.put("/players/me/profile", { ...values, bio: values.bio || null, sponsorshipInterests: values.sponsorshipInterests || null });
      toast.success("Profile saved");
      onSaved?.(saved.data);
    } catch (err) {
      if (err instanceof ApiError) for (const [k, msg] of Object.entries(err.fieldErrors())) form.setError(k as keyof FormValues, { message: msg });
      toast.error(errorMessage(err, "Could not save profile"));
    }
  });

  const listField = (name: "clubAffiliations" | "previousTeams" | "highlightVideoUrls", label: string, hint: string) => (
    <Field label={label} hint={hint} error={form.formState.errors[name]?.message as string | undefined}>
      <Input defaultValue={(form.getValues(name) ?? []).join(", ")} onBlur={(e) => form.setValue(name, e.target.value.split(",").map((s) => s.trim()).filter(Boolean), { shouldValidate: true })} />
    </Field>
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Display name" required error={form.formState.errors.displayName?.message} className="sm:col-span-2">
          <Input {...form.register("displayName")} />
        </Field>
        <Field label="Bio" hint="A few lines about how you play and what you're looking for." error={form.formState.errors.bio?.message} className="sm:col-span-2">
          <Textarea rows={3} {...form.register("bio")} />
        </Field>
        <Field label="Primary role" required error={form.formState.errors.primaryRole?.message}>
          <NativeSelect {...form.register("primaryRole")}>
            {PlayingRole.options.map((o) => (
              <option key={o} value={o}>
                {humanize(o)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Secondary role">
          <NativeSelect {...form.register("secondaryRole", { setValueAs: (v) => (v === "" ? null : v) })}>
            <option value="">None</option>
            {PlayingRole.options.map((o) => (
              <option key={o} value={o}>
                {humanize(o)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Batting" required>
          <NativeSelect {...form.register("battingStyle")}>
            {BattingStyle.options.map((o) => (
              <option key={o} value={o}>
                {humanize(o)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Bowling" required error={form.formState.errors.bowlingStyle?.message}>
          <NativeSelect {...form.register("bowlingStyle")}>
            {BowlingStyle.options.map((o) => (
              <option key={o} value={o}>
                {o === "none" ? "Does not bowl" : humanize(o)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Skill level" required>
          <NativeSelect {...form.register("skillLevel")}>
            {SkillLevel.options.map((o) => (
              <option key={o} value={o}>
                {humanize(o)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Age category" required>
          <NativeSelect {...form.register("ageCategory")}>
            {AgeCategory.options.map((o) => (
              <option key={o} value={o}>
                {humanize(o).replace("Under ", "Under-").replace("Over ", "Over-")}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Availability" required>
          <NativeSelect {...form.register("availability")}>
            {Availability.options.map((o) => (
              <option key={o} value={o}>
                {humanize(o)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Sponsorship interests" hint="e.g. equipment, kit, travel" error={form.formState.errors.sponsorshipInterests?.message}>
          <Input {...form.register("sponsorshipInterests")} />
        </Field>
      </div>

      <Field label="Preferred formats" required error={form.formState.errors.preferredFormats?.message}>
        <div className="flex flex-wrap gap-2">
          {MatchFormat.options.map((f) => {
            const on = formats.includes(f);
            return (
              <button key={f} type="button" aria-pressed={on} onClick={() => form.setValue("preferredFormats", on ? formats.filter((x) => x !== f) : [...formats, f], { shouldValidate: true })} className={cn("rounded-full border px-3 py-1 text-sm transition-colors", on ? "border-primary/60 bg-primary/15" : "border-border text-muted-foreground hover:bg-accent/60")}>
                {FORMAT_LABELS[f]}
              </button>
            );
          })}
        </div>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        {listField("clubAffiliations", "Club affiliations", "Comma-separated")}
        {listField("previousTeams", "Previous teams", "Comma-separated")}
        {listField("highlightVideoUrls", "Highlight video links", "Comma-separated URLs")}
      </div>

      <div className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Wicketkeeper</span>
          <Switch checked={form.watch("canKeepWicket")} onCheckedChange={(v) => form.setValue("canKeepWicket", v)} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Searchable in directory</span>
          <Switch checked={form.watch("isSearchable")} onCheckedChange={(v) => form.setValue("isSearchable", v)} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Open to recruitment</span>
          <Switch checked={form.watch("isOpenToRecruitment")} onCheckedChange={(v) => form.setValue("isOpenToRecruitment", v)} />
        </label>
      </div>

      <p className="text-xs text-muted-foreground">Statistics are never typed in here — they are derived from matches scored on the platform, and only authorised officials can mark them verified.</p>

      <Button type="submit" size="lg" loading={form.formState.isSubmitting} className="self-start">
        {submitLabel}
      </Button>
    </form>
  );
}

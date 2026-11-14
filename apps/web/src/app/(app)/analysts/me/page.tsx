"use client";

import { AnalystProfileEditor, ProfileGate } from "@/components/forms/professional-profiles";

export default function MyAnalystProfilePage() {
  return (
    <ProfileGate role="analyst" roleLabel="analyst" eyebrow="Smart Analysis" title="My analyst profile" description="What players and teams see when they browse the analyst marketplace. Requests, messages and reports are handled under My requests." backHref="/analysts" backLabel="Analyst marketplace">
      <AnalystProfileEditor />
    </ProfileGate>
  );
}

"use client";

import { OfficialProfileEditor, ProfileGate } from "@/components/forms/professional-profiles";

export default function MyOfficialProfilePage() {
  return (
    <ProfileGate role="umpire_scorer" roleLabel="umpire / scorer" eyebrow="Officials" title="My official profile" description="Organisers browse this directory when assigning umpires and scorers to matches and tournaments. Assignments and ratings accrue only from matches on the platform." backHref="/organisations?tab=officials" backLabel="Officials directory">
      <OfficialProfileEditor />
    </ProfileGate>
  );
}

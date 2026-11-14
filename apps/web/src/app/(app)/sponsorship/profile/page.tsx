"use client";

import { ProfileGate, SponsorProfileEditor } from "@/components/forms/professional-profiles";

export default function MySponsorProfilePage() {
  return (
    <ProfileGate role="sponsor" roleLabel="sponsor" eyebrow="Smart Sponsors" title="My sponsor profile" description="Teams, tournaments and athletes see this when you send a proposal. Budget is private and only used for matching." backHref="/sponsorship" backLabel="Sponsorship marketplace">
      <SponsorProfileEditor />
    </ProfileGate>
  );
}

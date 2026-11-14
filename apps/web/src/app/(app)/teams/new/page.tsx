"use client";

import { useRouter } from "next/navigation";
import { PageHeader, Notice } from "@/components/shared/states";
import { TeamForm } from "@/components/forms/team-form";
import { Card, CardContent } from "@/components/ui/card";

export default function NewTeamPage() {
  const router = useRouter();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader eyebrow="Teams" title="Create a team" description="You become the owner and captain. Next you can invite players, set the vice-captain and manage availability." />
      <Card>
        <CardContent className="p-5 sm:p-6">
          <TeamForm onSaved={(team) => router.push(`/teams/${team.id}/manage?welcome=1`)} />
        </CardContent>
      </Card>
      <Notice tone="info">When a match is created, active members are pre-selected as the playing side (up to the players-per-side of the format). Invite players by e-mail or from the directory on the team&apos;s management page.</Notice>
    </div>
  );
}

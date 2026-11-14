import { PublicHeader } from "@/components/shell/app-shell";
import { Footer } from "@/components/shell/footer";
import { AnalyticsShowcase, Hero, MarketplacesShowcase, RolesShowcase, ScoringPreview, SmartFormatsShowcase, SmartPlayShowcase, TeamsTournamentsShowcase } from "@/components/landing/sections";
import { ApiOffline } from "@/components/shared/states";
import { publicFetch } from "@/lib/api";
import type { MatchCard } from "@/lib/types";

export const revalidate = 30;

export default async function LandingPage() {
  const [live, recent, stats, leaders, tournaments, formats] = await Promise.all([
    publicFetch<MatchCard[]>("/matches/live", { pageSize: 1 }),
    publicFetch<MatchCard[]>("/matches", { pageSize: 4 }),
    publicFetch<{ matches: number; demoMatches: number; scoringEvents: number; users: number; demoUsers: number }>("/statistics/platform"),
    publicFetch<{ rows: { rank: number; playerId: string; fullName?: string; value: number; matches: number }[] }>("/leaderboards", { metric: "runs", format: "t20", pageSize: 6 }),
    publicFetch<{ id: string; name: string; status: string; format: string; city: string | null; country: string; approvedTeams?: number; matchCount?: number; completedMatches?: number; isDemo: boolean }[]>("/tournaments", { pageSize: 4 }),
    publicFetch<{ id: string; name: string; tagline: string | null; playersPerSide: number; oversPerInnings: number; ballsPerOver: number; isDemo?: boolean }[]>("/formats", { pageSize: 4, sort: "popular" }),
  ]);
  const apiReachable = stats !== null || recent !== null;

  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main className="flex-1">
        {!apiReachable ? (
          <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
            <ApiOffline />
          </div>
        ) : null}
        <Hero live={live?.[0] ?? null} stats={stats} />
        <ScoringPreview matches={recent ?? []} />
        <AnalyticsShowcase leaders={leaders?.rows ?? []} />
        <TeamsTournamentsShowcase tournaments={tournaments ?? []} />
        <SmartPlayShowcase />
        <SmartFormatsShowcase formats={formats ?? []} />
        <MarketplacesShowcase />
        <RolesShowcase />
      </main>
      <Footer />
    </div>
  );
}

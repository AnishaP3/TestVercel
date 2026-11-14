import Link from "next/link";
import { Logo } from "@/components/brand/logo";

const COLUMNS = [
  {
    title: "Play",
    links: [
      { href: "/matches", label: "Live scores" },
      { href: "/teams", label: "Teams" },
      { href: "/tournaments", label: "Tournaments" },
      { href: "/players", label: "Player directory" },
      { href: "/leaderboards", label: "Leaderboards" },
    ],
  },
  {
    title: "Smart tools",
    links: [
      { href: "/discovery", label: "SMART PLAY" },
      { href: "/formats", label: "SMART FORMATS" },
      { href: "/tools/nrr", label: "NRR calculator" },
      { href: "/tools/dls", label: "DLS workflow" },
    ],
  },
  {
    title: "Marketplaces",
    links: [
      { href: "/venues", label: "Venues" },
      { href: "/analysts", label: "Analysts" },
      { href: "/sponsorship", label: "Sponsorship" },
      { href: "/marketplace", label: "Equipment" },
      { href: "/recruitment", label: "Recruitment" },
    ],
  },
  {
    title: "Platform",
    links: [
      { href: "/community", label: "Community" },
      { href: "/organisations", label: "Clubs & academies" },
      { href: "/auth/register", label: "Create an account" },
      { href: "/auth/login", label: "Sign in" },
      { href: process.env.NEXT_PUBLIC_API_URL ? `${process.env.NEXT_PUBLIC_API_URL}/docs` : "http://localhost:4000/api/v1/docs", label: "API documentation" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-border/60 bg-background/60">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.4fr_repeat(4,1fr)] lg:px-8">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm text-muted-foreground">The Global Cricket Operating System — live scoring, verified statistics, competitions, discovery and marketplaces for every level of the game.</p>
          <p className="mt-4 text-xs text-muted-foreground/80">Statistics are only marked verified by authorised scorers, organisers or officials. Payments run in test mode until a provider is configured. No cash wagering.</p>
        </div>
        {COLUMNS.map((c) => (
          <div key={c.title}>
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{c.title}</h3>
            <ul className="mt-3 flex flex-col gap-2">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-foreground/80 transition-colors hover:text-primary">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border/60">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span>© {new Date().getFullYear()} SMART CRICKET. Built for players, captains, organisers, venues, analysts and sponsors.</span>
          <span>Demonstration data is always labelled “Demo”.</span>
        </div>
      </div>
    </footer>
  );
}

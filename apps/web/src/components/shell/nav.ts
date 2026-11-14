import type { UserRole } from "@smart-cricket/types";
import { Bell, BarChart3, Building2, CalendarDays, ClipboardList, Compass, Handshake, Home, LayoutDashboard, Megaphone, Package, Settings, Shield, ShoppingBag, Sparkles, Store, Swords, Trophy, Users, UserSearch, Video, Wand2, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown for everyone when empty; otherwise only for users holding one of these roles (admins see all). */
  roles?: UserRole[];
  /** Hidden from the public (signed-out) header. */
  authOnly?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Play",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, authOnly: true },
      { href: "/matches", label: "Matches", icon: Swords },
      { href: "/teams", label: "Teams", icon: Users },
      { href: "/tournaments", label: "Tournaments", icon: Trophy },
      { href: "/players", label: "Players", icon: UserSearch },
      { href: "/leaderboards", label: "Leaderboards", icon: BarChart3 },
    ],
  },
  {
    label: "Smart",
    items: [
      { href: "/discovery", label: "SMART PLAY", icon: Compass },
      { href: "/formats", label: "SMART FORMATS", icon: Wand2 },
      { href: "/tools/nrr", label: "NRR calculator", icon: ClipboardList },
      { href: "/tools/dls", label: "DLS workflow", icon: Sparkles },
    ],
  },
  {
    label: "Marketplaces",
    items: [
      { href: "/venues", label: "Venues", icon: Building2 },
      { href: "/analysts", label: "Analysts", icon: Video },
      { href: "/sponsorship", label: "Sponsorship", icon: Handshake },
      { href: "/marketplace", label: "Equipment", icon: Package },
      { href: "/recruitment", label: "Recruitment", icon: Megaphone },
      { href: "/organisations", label: "Clubs & academies", icon: Store },
    ],
  },
  {
    label: "Community",
    items: [
      { href: "/community", label: "Community", icon: Home },
      { href: "/notifications", label: "Notifications", icon: Bell, authOnly: true },
      { href: "/bookings", label: "My bookings", icon: CalendarDays, authOnly: true },
      { href: "/settings", label: "Settings", icon: Settings, authOnly: true },
      { href: "/admin", label: "Admin", icon: Shield, roles: ["administrator"], authOnly: true },
    ],
  },
];

export const PUBLIC_HEADER_LINKS = [
  { href: "/matches", label: "Live scores" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/discovery", label: "SMART PLAY" },
  { href: "/formats", label: "SMART FORMATS" },
  { href: "/venues", label: "Marketplaces" },
  { href: "/leaderboards", label: "Leaderboards" },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  player: "Player",
  team_captain: "Team Captain / Owner",
  tournament_organizer: "Tournament Organizer",
  venue_provider: "Venue Provider",
  analyst: "Cricket Analyst",
  sponsor: "Sponsor",
  coach_academy: "Coach / Academy",
  umpire_scorer: "Umpire / Scorer",
  club_association: "Club / Association",
  administrator: "Administrator",
};

export const ROLE_DESCRIPTIONS: Record<Exclude<UserRole, "administrator">, string> = {
  player: "Build a permanent cricket identity with verified statistics.",
  team_captain: "Create teams, manage squads, schedule matches and score them.",
  tournament_organizer: "Run leagues and knockouts with fixtures, standings and NRR.",
  venue_provider: "List grounds and nets, manage availability and booking requests.",
  analyst: "Offer video analysis and coaching reports to players and teams.",
  sponsor: "Discover and fund teams, tournaments and players.",
  coach_academy: "Run programs, enrol players and track development.",
  umpire_scorer: "Officiate and certify matches as an independent scorer.",
  club_association: "Administer clubs, affiliated teams and competitions.",
};

export { ShoppingBag };

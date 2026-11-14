import type { UserRole } from "@smart-cricket/types";
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  Calculator,
  CalendarRange,
  CloudRain,
  Compass,
  Handshake,
  LayoutDashboard,
  LineChart,
  MapPin,
  Megaphone,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trophy,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown only to these roles (any match). Omit for everyone. */
  roles?: UserRole[];
  /** Requires a signed-in user. */
  auth?: boolean;
  section: "play" | "compete" | "grow" | "account";
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, auth: true, section: "play" },
  { href: "/matches", label: "Matches", icon: Activity, section: "play" },
  { href: "/teams", label: "Teams", icon: Users, section: "play" },
  { href: "/players", label: "Players", icon: UsersRound, section: "play" },
  { href: "/discovery", label: "Find a game", icon: Compass, section: "play" },
  { href: "/tournaments", label: "Tournaments", icon: Trophy, section: "compete" },
  { href: "/leaderboards", label: "Leaderboards", icon: BarChart3, section: "compete" },
  { href: "/formats", label: "Smart Formats", icon: Sparkles, section: "compete" },
  { href: "/tools/nrr", label: "NRR calculator", icon: Calculator, section: "compete" },
  { href: "/tools/dls", label: "DLS workflow", icon: CloudRain, section: "compete" },
  { href: "/venues", label: "Venues", icon: MapPin, section: "grow" },
  { href: "/analysts", label: "Analysts", icon: LineChart, section: "grow" },
  { href: "/sponsorship", label: "Sponsorship", icon: Handshake, section: "grow" },
  { href: "/marketplace", label: "Marketplace", icon: ShoppingBag, section: "grow" },
  { href: "/organisations", label: "Clubs & academies", icon: Building2, section: "grow" },
  { href: "/community", label: "Community", icon: Megaphone, section: "grow" },
  { href: "/notifications", label: "Notifications", icon: Bell, auth: true, section: "account" },
  { href: "/settings", label: "Settings", icon: Settings, auth: true, section: "account" },
  { href: "/admin", label: "Admin", icon: ShieldCheck, roles: ["administrator"], auth: true, section: "account" },
];

export const SECTION_LABELS: Record<NavItem["section"], string> = {
  play: "Play",
  compete: "Compete",
  grow: "Grow",
  account: "Account",
};

export const CALENDAR_ICON = CalendarRange;

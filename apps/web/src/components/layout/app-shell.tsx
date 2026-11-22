"use client";

import { USER_ROLE_LABELS } from "@smart-cricket/types";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Bell, ChevronDown, LogOut, Menu, Plus, Search, Settings, User, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { NAV_ITEMS, SECTION_LABELS, type NavItem } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { Logo } from "../shared";
import { Button } from "../ui/button";
import { Avatar } from "../ui/misc";

function useVisibleNav(): NavItem[] {
  const { user } = useAuth();
  return useMemo(
    () =>
      NAV_ITEMS.filter((item) => {
        if (item.auth && !user) return false;
        if (item.roles && !item.roles.some((r) => user?.roles.includes(r))) return false;
        return true;
      }),
    [user],
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const items = useVisibleNav();
  const sections = (["play", "compete", "grow", "account"] as const).map((s) => ({ key: s, items: items.filter((i) => i.section === s) })).filter((s) => s.items.length);
  return (
    <nav className="flex flex-col gap-5 px-3 py-4">
      {sections.map((section) => (
        <div key={section.key}>
          <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/80">{SECTION_LABELS[section.key]}</div>
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "group flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-foreground",
                      active && "bg-sidebar-accent text-foreground shadow-[inset_2px_0_0_0_var(--primary)]",
                    )}
                  >
                    <item.icon className={cn("size-4 text-muted-foreground group-hover:text-foreground", active && "text-primary")} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function UserMenu() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  if (!user) return null;
  const roles = user.roles ?? [];
  const profileHref = roles.includes("player") ? `/players/${user.id}`: roles.includes("sponsor")
    ? "/sponsorship/profile" : roles.includes("analyst")
    ? "/analysts/me" : roles.includes("umpire_scorer")
    ? "/officials/me" : roles.includes("club_association") || roles.includes("coach_academy")
    ? "/organisations" : roles.includes("administrator")
    ? "/admin" : "/settings";

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button className="flex items-center gap-2 rounded-full border border-border/70 bg-card/60 py-1 pl-1 pr-2.5 text-sm hover:bg-accent">
          <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
          <span className="hidden max-w-[140px] truncate sm:inline">{user.fullName}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className="z-50 min-w-56 rounded-xl border border-border bg-popover p-1.5 shadow-xl animate-in fade-in-0 zoom-in-95">
          <div className="px-2.5 py-2">
            <div className="truncate text-sm font-medium">{user.fullName}</div>
            <div className="truncate text-xs text-muted-foreground">{user.email}</div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {user.roles.map((r) => (
                <span key={r} className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {USER_ROLE_LABELS[r]}
                </span>
              ))}
            </div>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item asChild>
            {/* <Link href={`/players/${user.id}`} className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none hover:bg-accent focus:bg-accent"> */}
            <Link href={profileHref} className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none hover:bg-accent focus:bg-accent">
              <User className="size-4" /> My profile
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild>
            <Link href="/settings" className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none hover:bg-accent focus:bg-accent">
              <Settings className="size-4" /> Settings
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item
            className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none hover:bg-accent focus:bg-accent"
            onSelect={async () => {
              await signOut();
              router.push("/");
            }}
          >
            <LogOut className="size-4" /> Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function NotificationBell() {
  return (
    <Link href="/notifications" className="relative rounded-full p-2 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Notifications">
      <Bell className="size-4.5" />
      <UnreadDot />
    </Link>
  );
}

function UnreadDot() {
  const { user } = useAuth();
  const { meta } = useApi<unknown[]>(user ? "/notifications" : null, { query: { pageSize: 1, unreadOnly: true } });
  const unread = Number((meta as { unread?: number } | undefined)?.unread ?? 0);
  if (!unread) return null;
  return <span className="absolute right-1.5 top-1.5 flex size-2 rounded-full bg-live ring-2 ring-background" />;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar/80 lg:flex">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">
          <Link href="/">
            <Logo />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          <SidebarNav />
        </div>
        <div className="border-t border-sidebar-border p-3 text-[11px] text-muted-foreground">
          {process.env.NEXT_PUBLIC_AUTH_PROVIDER === "local" || !process.env.NEXT_PUBLIC_SUPABASE_URL ? <span className="rounded-md bg-gold/10 px-1.5 py-0.5 text-gold">Local dev auth</span> : null} <span className="ml-1">v0.1 preview</span>
        </div>
      </aside>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-sidebar shadow-2xl animate-in slide-in-from-left">
            <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
              <Logo />
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-md p-1 hover:bg-accent">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarNav onNavigate={() => setOpen(false)} />
            </div>
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border/70 glass px-4 sm:px-6">
          <button className="rounded-md p-1.5 hover:bg-accent lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <Link href="/" className="lg:hidden">
            <Logo withText={false} size={26} />
          </Link>
          <form
            className="relative hidden max-w-md flex-1 md:block"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) router.push(`/players?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players, teams, tournaments…" className="h-9 w-full rounded-full border border-border/70 bg-background/50 pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/30" />
          </form>
          <div className="ml-auto flex items-center gap-1.5">
            {user ? (
              <>
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <Button size="sm" className="hidden sm:inline-flex">
                      <Plus /> Create
                    </Button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content align="end" sideOffset={8} className="z-50 min-w-48 rounded-xl border border-border bg-popover p-1.5 shadow-xl animate-in fade-in-0 zoom-in-95">
                      {[
                        ["/matches/new", "Match"],
                        ["/teams/new", "Team"],
                        ["/tournaments/new", "Tournament"],
                        ["/discovery?compose=1", "Find-a-game post"],
                        ["/formats", "Smart Format"],
                      ].map(([href, label]) => (
                        <DropdownMenu.Item key={href} asChild>
                          <Link href={href!} className="block cursor-pointer rounded-md px-2.5 py-2 text-sm outline-none hover:bg-accent focus:bg-accent">
                            {label}
                          </Link>
                        </DropdownMenu.Item>
                      ))}
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
                <NotificationBell />
                <UserMenu />
              </>
            ) : loading ? null : (
              <>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/auth/login?next=${encodeURIComponent(pathname)}`}>Sign in</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link href="/auth/register">Get started</Link>
                </Button>
              </>
            )}
          </div>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}

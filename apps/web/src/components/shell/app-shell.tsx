"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronDown, LogOut, Menu, Settings, User, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Avatar, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, Skeleton } from "@/components/ui/misc";
import { useAuth } from "@/lib/auth/context";
import { cn } from "@/lib/utils";
import { PUBLIC_HEADER_LINKS, ROLE_LABELS } from "./nav";

export function UserMenu() {
  const { user, loading, signOut } = useAuth();
  if (loading) return <Skeleton className="size-9 rounded-full" />;
  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
          <Link href="/auth/login">Sign in</Link>
        </Button>
        <Button asChild size="sm">
          <Link href="/auth/register">Get started</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Button asChild variant="ghost" size="icon" aria-label="Notifications" className="relative">
        <Link href="/notifications">
          <Bell />
          {user.unreadNotifications > 0 ? <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-live text-[9px] font-bold text-white">{user.unreadNotifications > 9 ? "9+" : user.unreadNotifications}</span> : null}
        </Link>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-2 rounded-full p-0.5 pr-2 hover:bg-accent outline-none focus-visible:ring-2 focus-visible:ring-ring/50" aria-label="Account menu">
            <Avatar src={user.avatarUrl} name={user.fullName} size="md" />
            <ChevronDown className="hidden size-3.5 text-muted-foreground sm:block" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="font-normal">
            <div className="truncate text-sm font-semibold text-foreground">{user.fullName}</div>
            <div className="truncate text-xs text-muted-foreground">{user.email}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {user.roles.slice(0, 3).map((r) => (
                <span key={r} className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {ROLE_LABELS[r]}
                </span>
              ))}
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href={`/players/${user.id}`}>
              <User /> My player profile
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/settings">
              <Settings /> Settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void signOut()}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Public marketing header for the landing page and public listing pages. */
export function PublicHeader() {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/70 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          {PUBLIC_HEADER_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={cn("rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground", pathname.startsWith(l.href) && "text-foreground")}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <UserMenu />
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen((o) => !o)} aria-label="Toggle menu">
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
      {open ? (
        <nav className="border-t border-border/60 px-4 py-3 md:hidden">
          <ul className="flex flex-col gap-1">
            {PUBLIC_HEADER_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={() => setOpen(false)} className="block rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
                  {l.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/auth/login" onClick={() => setOpen(false)} className="block rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
                Sign in
              </Link>
            </li>
          </ul>
        </nav>
      ) : null}
    </header>
  );
}

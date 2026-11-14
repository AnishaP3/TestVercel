import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={cn("shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id="sc-g" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="oklch(0.82 0.19 145)" />
          <stop offset="1" stopColor="oklch(0.55 0.15 150)" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="12" fill="url(#sc-g)" />
      {/* ball seam */}
      <circle cx="24" cy="24" r="12.5" stroke="oklch(0.15 0.03 150)" strokeWidth="2.2" />
      <path d="M17.5 13.5c-3 6.5-3 14.5 0 21M30.5 13.5c3 6.5 3 14.5 0 21" stroke="oklch(0.15 0.03 150)" strokeWidth="2" strokeLinecap="round" />
      <path d="M15.8 17.2l2.6 1.1M15.8 22.1l2.6 1.1M15.8 27l2.6 1.1M15.8 31.9l2.6 1.1M32.2 17.2l-2.6 1.1M32.2 22.1l-2.6 1.1M32.2 27l-2.6 1.1M32.2 31.9l-2.6 1.1" stroke="oklch(0.15 0.03 150)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className, href = "/", compact = false }: { className?: string; href?: string; compact?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5 font-display", className)} aria-label="SMART CRICKET home">
      <LogoMark size={compact ? 28 : 32} />
      {!compact ? (
        <span className="leading-none">
          <span className="block text-[15px] font-black tracking-[0.12em]">SMART CRICKET</span>
          <span className="block text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">Global Cricket OS</span>
        </span>
      ) : null}
    </Link>
  );
}

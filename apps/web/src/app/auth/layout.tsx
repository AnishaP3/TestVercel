import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden border-r border-border/60 bg-sidebar lg:flex lg:flex-col">
        <div className="grid-pattern absolute inset-0 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]" />
        <div className="relative z-10 flex h-full flex-col p-10">
          <Logo />
          <div className="my-auto max-w-md">
            <h2 className="text-3xl font-bold tracking-tight">One identity for everything you do in cricket.</h2>
            <p className="mt-4 text-muted-foreground">Score matches ball by ball, grow a verified career record, run your team or tournament, find games and connect with venues, analysts and sponsors.</p>
            <ul className="mt-8 flex flex-col gap-3 text-sm text-muted-foreground">
              <li className="flex items-center gap-3">
                <span className="flex size-7 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">1</span> Register and choose the roles you play.
              </li>
              <li className="flex items-center gap-3">
                <span className="flex size-7 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">2</span> Build your cricket profile.
              </li>
              <li className="flex items-center gap-3">
                <span className="flex size-7 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">3</span> Create or join a team and score your first match.
              </li>
            </ul>
          </div>
          <p className="text-xs text-muted-foreground">
            By continuing you agree to use the platform fairly: no fabricated results, no cash wagering. Statistics are only marked verified by authorised officials.
          </p>
        </div>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between p-4 lg:hidden">
          <Logo />
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
            Back to site
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </main>
    </div>
  );
}

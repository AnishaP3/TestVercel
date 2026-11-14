import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/auth/context";
import { TooltipProvider } from "@/components/ui/misc";
import { SITE_URL } from "@/lib/utils";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "SMART CRICKET — The Global Cricket Operating System", template: "%s · SMART CRICKET" },
  description: "Ball-by-ball live scoring, verified player statistics, team and tournament management, SMART PLAY discovery, SMART FORMATS and cricket marketplaces — one platform for every level of the game.",
  applicationName: "SMART CRICKET",
  openGraph: { title: "SMART CRICKET", description: "The Global Cricket Operating System", type: "website", siteName: "SMART CRICKET" },
};

export const viewport: Viewport = { themeColor: "#0b1020", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-dvh font-sans">
        <AuthProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </AuthProvider>
        <Toaster theme="dark" position="top-right" richColors closeButton toastOptions={{ classNames: { toast: "!bg-popover !border-border !text-foreground" } }} />
      </body>
    </html>
  );
}

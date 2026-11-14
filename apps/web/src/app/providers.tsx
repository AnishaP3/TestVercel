"use client";

import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/misc";
import { AuthProvider } from "@/lib/auth/context";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <TooltipProvider>
        {children}
        <Toaster theme="dark" position="top-right" richColors closeButton toastOptions={{ classNames: { toast: "!bg-popover !border-border !text-foreground" } }} />
      </TooltipProvider>
    </AuthProvider>
  );
}

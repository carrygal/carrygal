"use client";

import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/menu";
import { ServiceWorkerRegistration } from "@/components/pwa";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider>
      {children}
      <Toaster
        position="bottom-center"
        toastOptions={{
          classNames: {
            toast: "!rounded-lg !border !border-line !bg-surface !text-ink !shadow-lg !font-sans",
            description: "!text-ink-2",
            actionButton: "!bg-pine-700 !text-white",
          },
        }}
      />
      <ServiceWorkerRegistration />
    </TooltipProvider>
  );
}

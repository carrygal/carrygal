"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for insecure contexts (plain http on a LAN).
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function CopyButton({ text, label = "Kopiraj", copiedLabel = "Kopirano", ...props }: { text: string; label?: string; copiedLabel?: string } & ButtonProps) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      {...props}
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } else toast.error("Kopiranje ni uspelo. Povezavo označite in kopirajte ročno.");
      }}
    >
      {done ? <Check className="text-yes" /> : <Copy />}
      {label && (done ? copiedLabel : label)}
    </Button>
  );
}

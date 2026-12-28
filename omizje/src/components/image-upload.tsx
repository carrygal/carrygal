"use client";

import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Spinner } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media-url";
import { cn } from "@/lib/utils";

export async function uploadImage(file: File, fields: Record<string, string>) {
  const fd = new FormData();
  fd.set("file", file);
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  const res = await fetch("/api/uploads", { method: "POST", body: fd });
  const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!res.ok || !data.id) throw new Error(data.error ?? "Nalaganje ni uspelo.");
  return data.id;
}

/** Image picker that uploads immediately and stores the resulting media id in a hidden input. */
export function ImageUpload({
  name,
  defaultMediaId,
  kind,
  eventId,
  aspect = "cover",
  label = "Dodaj sliko",
  hint,
}: {
  name: string;
  defaultMediaId?: string | null;
  kind: "cover" | "contribution";
  eventId?: string;
  aspect?: "cover" | "square";
  label?: string;
  hint?: string;
}) {
  const [mediaId, setMediaId] = useState(defaultMediaId ?? "");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const id = await uploadImage(file, { kind, ...(eventId ? { eventId } : {}) });
      setMediaId(id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nalaganje ni uspelo.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const url = mediaUrl(mediaId || null);
  return (
    <div>
      <input type="hidden" name={name} value={mediaId} />
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      <div
        className={cn(
          "group relative overflow-hidden rounded-lg border border-dashed border-line-strong bg-canvas",
          aspect === "cover" ? "aspect-[3/1] min-h-28" : "aspect-square w-32",
          url && "border-solid border-line",
        )}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFile(e.dataTransfer.files?.[0]);
        }}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-sm text-ink-2 transition-colors hover:bg-sunken"
          >
            {busy ? <Spinner /> : <ImagePlus className="size-5 text-ink-3" />}
            <span className="font-medium">{busy ? "Nalagam …" : label}</span>
            {hint && !busy && <span className="text-xs text-ink-3">{hint}</span>}
          </button>
        )}
        {url && (
          <div className="absolute right-2 top-2 flex gap-1.5">
            <Button type="button" size="sm" variant="secondary" onClick={() => input.current?.click()} loading={busy}>
              Zamenjaj
            </Button>
            <Button type="button" size="icon-sm" variant="secondary" aria-label="Odstrani sliko" onClick={() => setMediaId("")}>
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

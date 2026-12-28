"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImageIcon, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog as D } from "radix-ui";
import { mediaUrl } from "@/lib/media-url";
import { uploadImage } from "@/components/image-upload";
import type { GuestView } from "@/server/guest";
import { deleteOwnPhotoAction } from "@/server/actions/gallery";

type Photo = NonNullable<GuestView["photos"]>[number];

export function GuestGallery({ photos, token, canUpload }: { photos: Photo[]; token: string | null; canUpload: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [open, setOpen] = useState<Photo | null>(null);

  async function onFiles(files: FileList | null) {
    if (!files?.length || !token) return;
    const list = Array.from(files).slice(0, 20);
    setBusy(list.length);
    let ok = 0;
    for (const f of list) {
      try {
        await uploadImage(f, { kind: "gallery", token });
        ok++;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Nalaganje ni uspelo.");
      }
      setBusy((b) => b - 1);
    }
    if (ok) toast.success(ok === 1 ? "Fotografija je dodana." : `Dodanih fotografij: ${ok}`);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div>
      {canUpload && token && (
        <div className="mb-4">
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
          <Button variant="secondary" onClick={() => input.current?.click()} loading={busy > 0}>
            <Camera /> {busy > 0 ? `Nalagam (${busy}) …` : "Dodaj fotografije"}
          </Button>
        </div>
      )}
      {photos.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-dashed border-line-strong py-10 text-center text-sm text-ink-3">
          <ImageIcon className="mb-2 size-5" />
          Še ni fotografij.
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {photos.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setOpen(p)} className="block aspect-square w-full overflow-hidden rounded-md bg-sunken">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(p.mediaId, "sm")!} alt={p.caption ?? "Fotografija z dogodka"} loading="lazy" className="size-full object-cover transition-transform duration-300 hover:scale-[1.03]" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <D.Root open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-ink/85 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <D.Content className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 outline-none">
            <D.Title className="sr-only">Fotografija</D.Title>
            <D.Description className="sr-only">{open?.caption ?? "Fotografija z dogodka"}</D.Description>
            {open && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(open.mediaId)!} alt={open.caption ?? ""} className="max-h-[82vh] max-w-full rounded-md object-contain" />
                <div className="mt-3 text-center text-sm text-white/85">
                  {open.caption && <div>{open.caption}</div>}
                  {open.uploaderName && <div className="text-xs text-white/60">Dodal(a): {open.uploaderName}</div>}
                  {open.mine && token && (
                    <button
                      type="button"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
                      onClick={async () => {
                        if (!window.confirm("Izbrišem to fotografijo?")) return;
                        const r = await deleteOwnPhotoAction(token, open.id);
                        if (r?.ok) {
                          toast.success(r.message);
                          setOpen(null);
                          router.refresh();
                        } else if (r) toast.error(r.error);
                      }}
                    >
                      <Trash2 className="size-3.5" /> Izbriši mojo fotografijo
                    </button>
                  )}
                </div>
              </>
            )}
            <D.Close asChild>
              <button className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" aria-label="Zapri">
                <X className="size-5" />
              </button>
            </D.Close>
          </D.Content>
        </D.Portal>
      </D.Root>
    </div>
  );
}

"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, ImageIcon, ImagePlus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog as D } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/controls";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/misc";
import { uploadImage } from "@/components/image-upload";
import { mediaUrl } from "@/lib/media-url";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { setEventFlagAction } from "@/server/actions/events";
import { deletePhotoAction, updateCaptionAction } from "@/server/actions/gallery";

type Photo = { id: string; mediaId: string; caption: string | null; uploaderName: string | null; createdAt: Date; byGuest: boolean };

export function GalleryManager({ eventId, photos, showGallery, guestsCanUpload }: { eventId: string; photos: Photo[]; showGallery: boolean; guestsCanUpload: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [open, setOpen] = useState<Photo | null>(null);
  const [toDelete, setToDelete] = useState<Photo | null>(null);
  const [visible, setVisible] = useState(showGallery);
  const [uploads, setUploads] = useState(guestsCanUpload);
  const [, start] = useTransition();

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, 40);
    setBusy(list.length);
    let ok = 0;
    for (const f of list) {
      try {
        await uploadImage(f, { kind: "gallery", eventId });
        ok++;
      } catch (e) {
        toast.error(`${f.name}: ${e instanceof Error ? e.message : "nalaganje ni uspelo"}`);
      }
      setBusy((b) => b - 1);
    }
    if (ok) toast.success(ok === 1 ? "Fotografija je dodana." : `Dodanih fotografij: ${ok}`);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  function flag(name: "showGallery" | "guestsCanUpload", v: boolean, set: (v: boolean) => void) {
    set(v);
    start(async () => {
      const r = await setEventFlagAction(eventId, name, v);
      if (!r?.ok) {
        set(!v);
        toast.error(r && !r.ok ? r.error : "Shranjevanje ni uspelo.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2.5 text-[13px] sm:flex-row sm:gap-6">
          <label className="flex items-center gap-2.5">
            <Switch checked={visible} onCheckedChange={(v) => flag("showGallery", v, setVisible)} aria-label="Gostje vidijo galerijo" />
            Gostje vidijo galerijo
          </label>
          <label className={cn("flex items-center gap-2.5", !visible && "opacity-50")}>
            <Switch checked={uploads} disabled={!visible} onCheckedChange={(v) => flag("guestsCanUpload", v, setUploads)} aria-label="Gostje lahko dodajajo" />
            Gostje lahko dodajajo fotografije
          </label>
        </div>
        <div>
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
          <Button onClick={() => input.current?.click()} loading={busy > 0}>
            <ImagePlus /> {busy > 0 ? `Nalagam (${busy}) …` : "Dodaj fotografije"}
          </Button>
        </div>
      </Card>

      {photos.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ImageIcon />}
            title="Galerija je prazna"
            description="Dodajte fotografije prostora pred dogodkom ali spomine po njem. Če dovolite, jih lahko dodajajo tudi gostje. Podatki o lokaciji (GPS) se iz fotografij odstranijo."
          />
        </Card>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((p) => (
            <li key={p.id} className="group relative overflow-hidden rounded-lg bg-sunken">
              <button type="button" onClick={() => setOpen(p)} className="block aspect-[4/3] w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(p.mediaId, "sm")!} alt={p.caption ?? "Fotografija"} loading="lazy" className="size-full object-cover" />
              </button>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/70 to-transparent px-2.5 pb-2 pt-6 text-[11.5px] text-white">
                <div className="truncate">{p.caption || (p.byGuest ? `Dodal(a): ${p.uploaderName ?? "gost"}` : formatRelative(p.createdAt))}</div>
              </div>
              <button
                type="button"
                onClick={() => setToDelete(p)}
                aria-label="Izbriši fotografijo"
                className="absolute right-2 top-2 rounded-full bg-ink/60 p-1.5 text-white opacity-0 transition-opacity hover:bg-ink/80 focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <D.Root open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-ink/85 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <D.Content className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-4 outline-none">
            <D.Title className="sr-only">Fotografija</D.Title>
            <D.Description className="sr-only">{open?.caption ?? "Fotografija z dogodka"}</D.Description>
            {open && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(open.mediaId)!} alt={open.caption ?? ""} className="max-h-[74vh] max-w-full rounded-md object-contain" />
                <CaptionEditor key={open.id} eventId={eventId} photo={open} onSaved={(c) => setOpen({ ...open, caption: c })} />
                <div className="flex items-center gap-3 text-xs text-white/60">
                  {open.uploaderName && <span>Dodal(a): {open.uploaderName}</span>}
                  <a href={mediaUrl(open.mediaId)!} download className="inline-flex items-center gap-1 text-white/80 hover:text-white">
                    <Download className="size-3.5" /> Prenesi
                  </a>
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

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(v) => !v && setToDelete(null)}
        title="Izbrišem fotografijo?"
        description="Fotografija bo trajno odstranjena tudi za goste."
        confirmLabel="Izbriši"
        destructive
        onConfirm={() => {
          const id = toDelete!.id;
          setToDelete(null);
          setOpen(null);
          start(async () => {
            const r = await deletePhotoAction(eventId, id);
            if (r?.ok) toast.success(r.message);
            else if (r) toast.error(r.error);
          });
        }}
      />
    </div>
  );
}

function CaptionEditor({ eventId, photo, onSaved }: { eventId: string; photo: Photo; onSaved: (c: string | null) => void }) {
  const [value, setValue] = useState(photo.caption ?? "");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex w-full max-w-md gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateCaptionAction(eventId, photo.id, value);
          if (r?.ok) {
            onSaved(value.trim() || null);
            toast.success("Opis je shranjen.");
          } else if (r) toast.error(r.error);
        });
      }}
    >
      <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Dodaj opis" maxLength={300} className="border-white/20 bg-white/10 text-white placeholder:text-white/50" aria-label="Opis fotografije" />
      <Button type="submit" variant="secondary" loading={pending} disabled={value === (photo.caption ?? "")}>
        Shrani
      </Button>
    </form>
  );
}

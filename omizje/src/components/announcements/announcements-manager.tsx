"use client";

import { useState, useTransition } from "react";
import { Megaphone, MoreHorizontal, Pencil, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { EmptyState } from "@/components/ui/misc";
import { ANNOUNCEMENT_KINDS, announcementKindLabel } from "@/lib/constants";
import type { Announcement, AnnouncementKind } from "@/lib/db/schema";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createAnnouncementAction, deleteAnnouncementAction, togglePinAction, updateAnnouncementAction, type Audience } from "@/server/actions/announcements";

type Delivery = { sent: number; failed: number; skipped: number };

export function AnnouncementsManager({
  eventId,
  announcements,
  deliveries,
  emailEnabled,
  templates,
  recipients,
}: {
  eventId: string;
  announcements: Announcement[];
  deliveries: Record<string, Delivery>;
  emailEnabled: boolean;
  templates: Partial<Record<AnnouncementKind, { title: string; body: string }>>;
  recipients: Record<Audience, { total: number; withEmail: number }>;
}) {
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<Announcement | null>(null);
  const [, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string } | null>) =>
    start(async () => {
      const r = await fn();
      if (r?.ok) r.message && toast.success(r.message);
      else if (r) toast.error(r.error);
    });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-[13px] leading-relaxed text-ink-2">
          Obvestila se prikažejo na vabilu vseh gostov, takoj in brez osveževanja.
          {emailEnabled ? " Po želji jih pošljete tudi po e-pošti." : " Pošiljanje e-pošte ni nastavljeno, zato jih gostje vidijo le na vabilu."}
        </p>
        <Button onClick={() => setCreating(true)}>
          <Plus /> Novo obvestilo
        </Button>
      </div>

      {announcements.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Megaphone />}
            title="Še ni obvestil"
            description="Sporočite spremembo ure ali lokacije, navodila za parkiranje, kaj obleči ali opomnik dan pred dogodkom."
            action={
              <Button onClick={() => setCreating(true)}>
                <Plus /> Novo obvestilo
              </Button>
            }
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {announcements.map((a) => {
            const d = deliveries[a.id];
            return (
              <li key={a.id}>
                <Card className={cn("p-5", a.pinned && "border-clay-200")}>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                        {a.pinned && (
                          <span className="inline-flex items-center gap-1 font-medium text-clay-600">
                            <Pin className="size-3.5" /> Pripeto
                          </span>
                        )}
                        <Badge tone={a.kind === "location_change" || a.kind === "time_change" ? "clay" : "neutral"}>{announcementKindLabel(a.kind)}</Badge>
                        <span title={formatDateTime(a.createdAt)}>{formatRelative(a.createdAt)}</span>
                        {a.updatedAt.getTime() - a.createdAt.getTime() > 60_000 && <span>· urejeno</span>}
                      </div>
                      <h3 className="mt-2 text-[15px] font-semibold">{a.title}</h3>
                      <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-2">{a.body}</p>
                      {d && (
                        <p className="mt-3 text-xs text-ink-3">
                          E-pošta: poslano {d.sent}
                          {d.failed ? `, neuspešno ${d.failed}` : ""}
                          {d.skipped ? `, brez naslova ${d.skipped}` : ""}
                        </p>
                      )}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label="Možnosti obvestila">
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onSelect={() => setEditing(a)}>
                          <Pencil /> Uredi
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => run(() => togglePinAction(eventId, a.id, !a.pinned))}>
                          {a.pinned ? <PinOff /> : <Pin />} {a.pinned ? "Odpni" : "Pripni na vrh"}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem destructive onSelect={() => setToDelete(a)}>
                          <Trash2 /> Izbriši
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={creating || !!editing}
        onOpenChange={(v) => {
          if (!v) {
            setCreating(false);
            setEditing(null);
          }
        }}
      >
        <DialogContent title={editing ? "Uredi obvestilo" : "Novo obvestilo"} size="md">
          {(creating || editing) && (
            <AnnouncementForm
              key={editing?.id ?? "new"}
              eventId={eventId}
              item={editing}
              emailEnabled={emailEnabled}
              templates={templates}
              recipients={recipients}
              onDone={() => {
                setCreating(false);
                setEditing(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(v) => !v && setToDelete(null)}
        title="Izbrišem obvestilo?"
        description="Gostje ga ne bodo več videli na vabilu. Že poslanih e-sporočil ni mogoče preklicati."
        confirmLabel="Izbriši"
        destructive
        onConfirm={() => {
          const id = toDelete!.id;
          setToDelete(null);
          run(() => deleteAnnouncementAction(eventId, id));
        }}
      />
    </div>
  );
}

function AnnouncementForm({
  eventId,
  item,
  emailEnabled,
  templates,
  recipients,
  onDone,
}: {
  eventId: string;
  item: Announcement | null;
  emailEnabled: boolean;
  templates: Partial<Record<AnnouncementKind, { title: string; body: string }>>;
  recipients: Record<Audience, { total: number; withEmail: number }>;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<AnnouncementKind>(item?.kind ?? "info");
  const [title, setTitle] = useState(item?.title ?? "");
  const [body, setBody] = useState(item?.body ?? "");
  const [pinned, setPinned] = useState(item?.pinned ?? false);
  const [notify, setNotify] = useState(false);
  const [audience, setAudience] = useState<Audience>("attending");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const r = recipients[audience];

  function pickKind(k: AnnouncementKind) {
    setKind(k);
    const t = templates[k];
    // Prefill only when the organizer has not typed anything yet.
    if (t && !title.trim() && !body.trim()) {
      setTitle(t.title);
      setBody(t.body);
    }
    if (k === "location_change" || k === "time_change") setPinned(true);
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const input = { kind, title, body, pinned, notifyEmail: emailEnabled && notify, audience };
          const res = item ? await updateAnnouncementAction(eventId, item.id, input) : await createAnnouncementAction(eventId, input);
          if (res?.ok) {
            toast.success(res.message ?? "Shranjeno.");
            onDone();
          } else if (res) {
            setError(res.error);
            setErrors(res.fieldErrors ?? {});
          }
        });
      }}
    >
      {error && <div className="rounded-md border border-no/20 bg-no-soft px-3 py-2 text-sm text-no">{error}</div>}
      <div className="flex flex-wrap gap-1.5">
        {ANNOUNCEMENT_KINDS.map((k) => (
          <button
            key={k.value}
            type="button"
            aria-pressed={kind === k.value}
            onClick={() => pickKind(k.value)}
            className={cn(
              "rounded-full border px-3 py-1 text-[13px] transition-colors",
              kind === k.value ? "border-pine-700 bg-pine-50 font-medium text-pine-800" : "border-line text-ink-2 hover:border-line-strong",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>
      {(kind === "location_change" || kind === "time_change") && (
        <p className="rounded-md bg-clay-50 px-3 py-2 text-xs leading-relaxed text-clay-700">
          Spremembo vnesite tudi v nastavitvah dogodka: vabilo, koledar in zemljevid vedno prikazujejo trenutne podatke dogodka.
        </p>
      )}
      <Field label="Naslov" htmlFor="ann-title" error={errors.title?.[0]}>
        <Input id="ann-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} required autoFocus />
      </Field>
      <Field label="Besedilo" htmlFor="ann-body" error={errors.body?.[0]}>
        <Textarea id="ann-body" value={body} onChange={(e) => setBody(e.target.value)} rows={6} maxLength={5000} required />
      </Field>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={pinned} onCheckedChange={(v) => setPinned(v === true)} />
        Pripni na vrh vabila
      </label>
      {emailEnabled ? (
        <div className="rounded-lg border border-line p-3.5">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium">
            <Checkbox checked={notify} onCheckedChange={(v) => setNotify(v === true)} />
            {item ? "Ponovno pošlji po e-pošti" : "Pošlji tudi po e-pošti"}
          </label>
          {notify && (
            <div className="mt-3 flex flex-col gap-2 pl-6">
              <NativeSelect value={audience} onChange={(e) => setAudience(e.target.value as Audience)} aria-label="Prejemniki">
                <option value="attending">Gostom, ki pridejo ali morda pridejo</option>
                <option value="all">Vsem, ki niso odpovedali</option>
                <option value="pending">Gostom brez odgovora</option>
              </NativeSelect>
              <p className="text-xs text-ink-3">
                Vabil: {r.total}, z e-naslovom: {r.withEmail}. {r.total > r.withEmail ? "Ostali obvestilo vidijo na vabilu." : ""}
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="rounded-md bg-canvas px-3 py-2 text-xs leading-relaxed text-ink-3">
          Pošiljanje e-pošte ni nastavljeno. Obvestilo bo objavljeno na vabilih; če želite goste opozoriti, jim povezavo pošljite prek WhatsAppa ali SMS-a.
        </p>
      )}
      <DialogFooter>
        <Button type="submit" loading={pending}>
          {item ? "Shrani" : notify && emailEnabled ? "Objavi in pošlji" : "Objavi"}
        </Button>
      </DialogFooter>
    </form>
  );
}

"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Baby,
  Check,
  ChevronDown,
  Copy,
  Crown,
  Download,
  Eye,
  Mail,
  MessageCircle,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menu";
import { EmptyState, StatusBadge, StatusDot } from "@/components/ui/misc";
import { copyText } from "@/components/events/copy-button";
import { DIETARY_OPTIONS, dietaryLabel, groupColor, STATUS_META } from "@/lib/constants";
import type { GuestGroup, InvitationStatus } from "@/lib/db/schema";
import { countLabel, formatRelative, GUESTS, INVITATIONS, PEOPLE } from "@/lib/format";
import { cn, compareSl } from "@/lib/utils";
import {
  deleteGuestsAction,
  markRemindedAction,
  regenerateInvitationLinkAction,
  sendRemindersAction,
  setGuestsGroupAction,
  setGuestsStatusAction,
  toggleVipAction,
} from "@/server/actions/guests";
import type { GuestRow } from "@/server/queries";
import { GuestDialog } from "./guest-dialog";
import { GroupsDialog } from "./groups-dialog";
import { ImportDialog } from "./import-dialog";

type Filter = "all" | InvitationStatus;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Vsi" },
  { value: "yes", label: "Prihaja" },
  { value: "maybe", label: "Morda" },
  { value: "no", label: "Ne prihaja" },
  { value: "pending", label: "Brez odgovora" },
];

export type GuestSettings = {
  allowPlusOnes: boolean;
  defaultPlusOnes: number;
  allowChildren: boolean;
  collectDietary: boolean;
};

function inviteUrl(appUrl: string, token: string) {
  return `${appUrl}/v/${token}`;
}

function inviteMessage(eventTitle: string, name: string, url: string) {
  return `Pozdravljeni, ${name}! Vabljeni na dogodek »${eventTitle}«. Udeležbo potrdite tukaj: ${url}`;
}

function attendingPeople(g: GuestRow) {
  if (g.status === "no") return [];
  return g.attendees.filter((a) => a.attending !== false);
}

export function GuestsManager({
  eventId,
  eventTitle,
  appUrl,
  guests,
  groups,
  settings,
  emailEnabled,
}: {
  eventId: string;
  eventTitle: string;
  appUrl: string;
  guests: GuestRow[];
  groups: GuestGroup[];
  settings: GuestSettings;
  emailEnabled: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const initial = (sp.get("status") as Filter) ?? "all";
  const [filter, setFilter] = useState<Filter>(FILTERS.some((f) => f.value === initial) ? initial : "all");
  const [group, setGroup] = useState<string>("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"name" | "responded" | "status">("name");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<GuestRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [qrFor, setQrFor] = useState<GuestRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [pending, start] = useTransition();

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const counts = useMemo(() => {
    const c = { all: guests.length, yes: 0, maybe: 0, no: 0, pending: 0, peopleYes: 0, peopleMaybe: 0, children: 0 };
    for (const g of guests) {
      c[g.status]++;
      const people = attendingPeople(g);
      if (g.status === "yes") {
        c.peopleYes += people.length;
        c.children += people.filter((p) => p.isChild).length;
      }
      if (g.status === "maybe") c.peopleMaybe += people.length;
    }
    return c;
  }, [guests]);

  const groupCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const g of guests) if (g.groupId) m[g.groupId] = (m[g.groupId] ?? 0) + 1;
    return m;
  }, [guests]);

  const visible = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase("sl");
    const order: Record<InvitationStatus, number> = { yes: 0, maybe: 1, pending: 2, no: 3 };
    return guests
      .filter((g) => filter === "all" || g.status === filter)
      .filter((g) => !group || (group === "none" ? !g.groupId : g.groupId === group))
      .filter(
        (g) =>
          !needle ||
          g.name.toLocaleLowerCase("sl").includes(needle) ||
          g.attendees.some((a) => a.name.toLocaleLowerCase("sl").includes(needle)) ||
          (g.email ?? "").toLowerCase().includes(needle) ||
          (g.phone ?? "").replace(/\s/g, "").includes(needle.replace(/\s/g, "")),
      )
      .sort((a, b) => {
        if (sort === "responded") return (b.respondedAt ? +new Date(b.respondedAt) : 0) - (a.respondedAt ? +new Date(a.respondedAt) : 0);
        if (sort === "status") return order[a.status] - order[b.status] || compareSl(a.name, b.name);
        return Number(b.isVip) - Number(a.isVip) || compareSl(a.name, b.name);
      });
  }, [guests, filter, group, q, sort]);

  const selectedIds = [...selected].filter((id) => guests.some((g) => g.id === id));
  const allVisibleSelected = visible.length > 0 && visible.every((g) => selected.has(g.id));

  function toggle(id: string, on: boolean) {
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  }

  function run<T>(fn: () => Promise<{ ok: true; message?: string; data?: T } | { ok: false; error: string } | null>, after?: (data?: T) => void) {
    start(async () => {
      const r = await fn();
      if (r?.ok) {
        if (r.message) toast.success(r.message);
        after?.(r.data);
        router.refresh();
      } else if (r) toast.error(r.error);
    });
  }

  async function copyLink(g: GuestRow) {
    if (await copyText(inviteUrl(appUrl, g.token))) toast.success(`Povezava za ${g.name} je kopirana.`);
    else toast.error("Kopiranje ni uspelo.");
  }

  const pendingWithEmail = guests.filter((g) => g.status === "pending" && g.email).length;

  if (guests.length === 0) {
    return (
      <>
        <div className="rounded-xl border border-line bg-surface shadow-xs">
          <EmptyState
            icon={<Users />}
            title="Seznam gostov je še prazen"
            description="Dodajte goste posamično ali uvozite seznam. Vsak dobi osebno povezavo za potrditev udeležbe. Lahko pa delite tudi skupno povezavo."
            action={
              <>
                <Button
                  onClick={() => {
                    setEditing(null);
                    setDialogOpen(true);
                  }}
                >
                  <UserPlus /> Dodaj gosta
                </Button>
                <ImportDialog eventId={eventId} />
              </>
            }
          />
        </div>
        <GuestDialog open={dialogOpen} onOpenChange={setDialogOpen} eventId={eventId} guest={editing} groups={groups} settings={settings} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Status summary – doubles as filter */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(
          [
            { f: "all", label: "Vabila", value: counts.all, sub: countLabel(counts.peopleYes + counts.peopleMaybe, PEOPLE) + " pride ali morda" },
            { f: "yes", label: "Prihaja", value: counts.peopleYes, sub: `${countLabel(counts.yes, INVITATIONS)}${counts.children ? ` · ${counts.children} otr.` : ""}` },
            { f: "maybe", label: "Morda", value: counts.peopleMaybe, sub: countLabel(counts.maybe, INVITATIONS) },
            { f: "no", label: "Ne prihaja", value: counts.no, sub: countLabel(counts.no, INVITATIONS) },
            { f: "pending", label: "Brez odgovora", value: counts.pending, sub: countLabel(counts.pending, INVITATIONS) },
          ] as const
        ).map((s) => (
          <button
            key={s.f}
            type="button"
            onClick={() => setFilter(s.f)}
            aria-pressed={filter === s.f}
            className={cn(
              "group rounded-lg border bg-surface px-3.5 py-3 text-left transition-colors hover:border-line-strong",
              filter === s.f ? "border-ink/70 shadow-xs" : "border-line",
              s.f === "all" && "col-span-2 sm:col-span-1",
            )}
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
              {s.f !== "all" && <StatusDot status={s.f} />}
              {s.label}
            </div>
            <div className="mt-1 font-display text-[26px] leading-none tabular text-ink">{s.value}</div>
            <div className="mt-1 truncate text-[11.5px] text-ink-3">{s.sub}</div>
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 lg:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Išči po imenu, e-pošti, telefonu" className="pl-8" aria-label="Iskanje gostov" />
            {q && (
              <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink" onClick={() => setQ("")} aria-label="Počisti iskanje">
                <X className="size-4" />
              </button>
            )}
          </div>
          {groups.length > 0 && (
            <NativeSelect value={group} onChange={(e) => setGroup(e.target.value)} className="w-auto min-w-[150px]" aria-label="Skupina">
              <option value="">Vse skupine</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({groupCounts[g.id] ?? 0})
                </option>
              ))}
              <option value="none">Brez skupine</option>
            </NativeSelect>
          )}
          <NativeSelect value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="w-auto" aria-label="Razvrsti">
            <option value="name">Po imenu</option>
            <option value="status">Po odgovoru</option>
            <option value="responded">Najnovejši odgovori</option>
          </NativeSelect>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GroupsDialog eventId={eventId} groups={groups} counts={groupCounts} />
          <ImportDialog eventId={eventId} />
          <Button asChild variant="secondary">
            <a href={`/api/events/${eventId}/export/guests`} download>
              <Download /> Izvozi
            </a>
          </Button>
          <Button
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            <UserPlus /> Dodaj gosta
          </Button>
        </div>
      </div>

      {counts.pending > 0 && filter === "pending" && (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface px-4 py-3 text-[13px] text-ink-2 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {countLabel(counts.pending, GUESTS)} še ni odgovorilo.{" "}
            {emailEnabled
              ? pendingWithEmail
                ? `${pendingWithEmail} jih ima vpisan e-naslov.`
                : "Nihče od njih nima vpisanega e-naslova."
              : "Opomnik jim pošljite prek WhatsAppa ali SMS-a v meniju posameznega gosta."}
          </span>
          {emailEnabled && pendingWithEmail > 0 && (
            <Button
              size="sm"
              variant="secondary"
              loading={pending}
              onClick={() =>
                run(() =>
                  sendRemindersAction(
                    eventId,
                    guests.filter((g) => g.status === "pending" && g.email).map((g) => g.id),
                  ),
                )
              }
            >
              <Send /> Pošlji opomnik po e-pošti
            </Button>
          )}
        </div>
      )}

      {/* Bulk bar */}
      {selectedIds.length > 0 && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-ink/10 bg-ink px-3 py-2 text-[13px] text-white shadow-md animate-in fade-in slide-in-from-top-1">
          <span className="mr-1 font-medium tabular">Izbranih: {selectedIds.length}</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
                Odgovor <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Nastavi odgovor</DropdownMenuLabel>
              {(["yes", "maybe", "no", "pending"] as const).map((s) => (
                <DropdownMenuItem key={s} onSelect={() => run(() => setGuestsStatusAction(eventId, selectedIds, s))}>
                  <StatusDot status={s} /> {STATUS_META[s].label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {groups.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
                  Skupina <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {groups.map((g) => (
                  <DropdownMenuItem key={g.id} onSelect={() => run(() => setGuestsGroupAction(eventId, selectedIds, g.id))}>
                    <span className="size-2 rounded-full" style={{ background: groupColor(g.color).dot }} /> {g.name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => run(() => setGuestsGroupAction(eventId, selectedIds, null))}>Odstrani iz skupine</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {emailEnabled && (
            <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => run(() => sendRemindersAction(eventId, selectedIds))}>
              <Send /> Pošlji vabilo
            </Button>
          )}
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setConfirmDelete(selectedIds)}>
            <Trash2 /> Odstrani
          </Button>
          <button type="button" className="ml-auto rounded p-1 text-white/70 hover:text-white" onClick={() => setSelected(new Set())} aria-label="Počisti izbor">
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* List */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        {visible.length === 0 ? (
          <EmptyState compact icon={<Search />} title="Ni zadetkov" description="Spremenite iskanje ali filter." />
        ) : (
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead className="hidden border-b border-line bg-canvas/60 text-xs text-ink-3 md:table-header-group">
              <tr>
                <th className="w-10 py-2.5 pl-4">
                  <Checkbox
                    checked={allVisibleSelected}
                    onCheckedChange={(v) => setSelected(v === true ? new Set(visible.map((g) => g.id)) : new Set())}
                    aria-label="Izberi vse"
                  />
                </th>
                <th className="py-2.5 pr-3 font-medium">Gost</th>
                <th className="py-2.5 pr-3 font-medium">Odgovor</th>
                <th className="hidden py-2.5 pr-3 font-medium lg:table-cell">Skupina</th>
                <th className="hidden py-2.5 pr-3 font-medium xl:table-cell">Sedež</th>
                <th className="w-[120px] py-2.5 pr-4 text-right font-medium">
                  <span className="sr-only">Dejanja</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((g) => {
                const people = attendingPeople(g);
                const grp = g.groupId ? groupById.get(g.groupId) : null;
                const open = expanded === g.id;
                const seated = g.attendees.filter((a) => a.seat);
                const hasDiet = g.attendees.some((a) => a.dietary.length || a.allergies);
                return (
                  <Fragment key={g.id}>
                    <tr className={cn("group/row align-top transition-colors hover:bg-canvas/50", selected.has(g.id) && "bg-pine-50/40")}>
                      <td className="py-3 pl-4">
                        <Checkbox checked={selected.has(g.id)} onCheckedChange={(v) => toggle(g.id, v === true)} aria-label={`Izberi ${g.name}`} className="mt-0.5" />
                      </td>
                      <td className="py-3 pr-3">
                        <button type="button" className="block w-full text-left" onClick={() => setExpanded(open ? null : g.id)} aria-expanded={open}>
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-ink">{g.name}</span>
                            {g.isVip && <Crown className="size-3.5 text-clay-500" aria-label="VIP" />}
                            {g.source === "open_link" && (
                              <Badge tone="outline" className="h-[18px] px-1.5 text-[10.5px]">
                                skupna povezava
                              </Badge>
                            )}
                            {g.guestMessage && <MessageSquareText className="size-3.5 text-pine-600" aria-label="Sporočilo gosta" />}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-3">
                            {g.attendees.length > 1 || g.attendees[0]?.name !== g.name ? (
                              <span className="truncate">
                                {g.attendees.map((a, i) => (
                                  <span key={a.id} className={cn(a.attending === false && "line-through decoration-ink-3/60")}>
                                    {i > 0 && ", "}
                                    {a.name}
                                    {a.isChild && " (otrok)"}
                                  </span>
                                ))}
                              </span>
                            ) : null}
                            {g.maxExtraGuests > 0 && <span>+{g.maxExtraGuests} spremljevalec</span>}
                            {hasDiet && <span className="text-pine-700">prehrana</span>}
                          </div>
                          {/* mobile meta */}
                          <div className="mt-2 flex flex-wrap items-center gap-2 md:hidden">
                            <StatusBadge status={g.status} />
                            {g.status !== "no" && g.status !== "pending" && <span className="text-xs text-ink-2">{countLabel(people.length, PEOPLE)}</span>}
                            {grp && <GroupChip group={grp} />}
                          </div>
                        </button>
                      </td>
                      <td className="hidden py-3 pr-3 md:table-cell">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={g.status} />
                          <span className="text-[11.5px] text-ink-3">
                            {g.respondedAt
                              ? `${g.status === "pending" ? "" : countLabel(people.length, PEOPLE) + " · "}${formatRelative(g.respondedAt)}`
                              : g.lastViewedAt
                                ? (
                                    <span className="inline-flex items-center gap-1">
                                      <Eye className="size-3" /> odprto {formatRelative(g.lastViewedAt)}
                                    </span>
                                  )
                                : g.reminderSentAt
                                  ? `opomnjen ${formatRelative(g.reminderSentAt)}`
                                  : "vabilo še ni odprto"}
                          </span>
                        </div>
                      </td>
                      <td className="hidden py-3 pr-3 lg:table-cell">{grp ? <GroupChip group={grp} /> : <span className="text-ink-3">—</span>}</td>
                      <td className="hidden py-3 pr-3 text-[12.5px] text-ink-2 xl:table-cell">
                        {seated.length === 0 ? (
                          <span className="text-ink-3">{people.length && g.status !== "pending" ? "Ni razporejen" : "—"}</span>
                        ) : (
                          <span>
                            {[...new Set(seated.map((a) => a.seat!.tableName))].join(", ")}
                            {seated.length < people.length && <span className="text-ink-3"> · {seated.length}/{people.length}</span>}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center justify-end gap-0.5">
                          <Tooltip content="Kopiraj osebno povezavo">
                            <Button variant="ghost" size="icon-sm" onClick={() => copyLink(g)} aria-label="Kopiraj povezavo">
                              <Copy />
                            </Button>
                          </Tooltip>
                          <RowMenu
                            guest={g}
                            appUrl={appUrl}
                            eventTitle={eventTitle}
                            onEdit={() => {
                              setEditing(g);
                              setDialogOpen(true);
                            }}
                            onQr={() => setQrFor(g)}
                            onDelete={() => setConfirmDelete([g.id])}
                            onVip={() => run(() => toggleVipAction(eventId, g.id, !g.isVip))}
                            onRegenerate={() => run(() => regenerateInvitationLinkAction(eventId, g.id))}
                            onShared={() => run(() => markRemindedAction(eventId, [g.id]))}
                            onSendEmail={emailEnabled && g.email ? () => run(() => sendRemindersAction(eventId, [g.id])) : undefined}
                            onStatus={(s) => run(() => setGuestsStatusAction(eventId, [g.id], s))}
                          />
                        </div>
                      </td>
                    </tr>
                    {open && (
                      <tr className="bg-canvas/50">
                        <td />
                        <td colSpan={5} className="pb-4 pr-4 pt-1">
                          <GuestDetails guest={g} appUrl={appUrl} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
        {visible.length > 0 && (
          <div className="flex items-center justify-between border-t border-line bg-canvas/40 px-4 py-2.5 text-xs text-ink-3">
            <span>
              Prikazano {visible.length} od {guests.length}
            </span>
            <span className="hidden sm:inline">Kliknite ime za podrobnosti</span>
          </div>
        )}
      </div>

      <GuestDialog open={dialogOpen} onOpenChange={setDialogOpen} eventId={eventId} guest={editing} groups={groups} settings={settings} />

      <Dialog open={!!qrFor} onOpenChange={(v) => !v && setQrFor(null)}>
        <DialogContent title={qrFor ? `QR koda: ${qrFor.name}` : "QR koda"} description="Gost jo skenira s telefonom in odpre svoje osebno vabilo." size="sm">
          {qrFor && (
            <div className="flex flex-col items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/events/${eventId}/qr?invitation=${qrFor.id}&t=${qrFor.token.slice(0, 6)}`} alt={`QR koda za ${qrFor.name}`} className="size-56 rounded-md border border-line bg-white p-2" />
              <Button asChild variant="secondary">
                <a href={`/api/events/${eventId}/qr?invitation=${qrFor.id}&format=png`} download>
                  <Download /> Prenesi PNG
                </a>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(v) => !v && setConfirmDelete(null)}
        title={confirmDelete && confirmDelete.length > 1 ? `Odstranim ${countLabel(confirmDelete.length, INVITATIONS)}?` : "Odstranim gosta?"}
        description="Odstranjeni bodo tudi njihovi odgovori, prispevki in sedeži. Osebna povezava preneha delovati. Tega ni mogoče razveljaviti."
        confirmLabel="Odstrani"
        destructive
        onConfirm={() => {
          const ids = confirmDelete ?? [];
          setConfirmDelete(null);
          run(
            () => deleteGuestsAction(eventId, ids),
            () => setSelected((s) => new Set([...s].filter((id) => !ids.includes(id)))),
          );
        }}
      />
    </div>
  );
}

function GroupChip({ group }: { group: GuestGroup }) {
  const c = groupColor(group.color);
  return (
    <span className="inline-flex max-w-[160px] items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: c.soft, color: c.text }}>
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: c.dot }} />
      <span className="truncate">{group.name}</span>
    </span>
  );
}

function RowMenu({
  guest,
  appUrl,
  eventTitle,
  onEdit,
  onQr,
  onDelete,
  onVip,
  onRegenerate,
  onShared,
  onSendEmail,
  onStatus,
}: {
  guest: GuestRow;
  appUrl: string;
  eventTitle: string;
  onEdit: () => void;
  onQr: () => void;
  onDelete: () => void;
  onVip: () => void;
  onRegenerate: () => void;
  onShared: () => void;
  onSendEmail?: () => void;
  onStatus: (s: InvitationStatus) => void;
}) {
  const url = inviteUrl(appUrl, guest.token);
  const msg = inviteMessage(eventTitle, guest.attendees[0]?.name.split(" ")[0] ?? guest.name, url);
  const phone = (guest.phone ?? "").replace(/[^\d+]/g, "");
  const waPhone = phone.startsWith("+") ? phone.slice(1) : phone.startsWith("00") ? phone.slice(2) : phone.startsWith("0") ? `386${phone.slice(1)}` : phone;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Možnosti za ${guest.name}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil /> Uredi
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Pošlji vabilo</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer noopener" onClick={onShared}>
            <MessageCircle /> WhatsApp
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={`sms:${phone}?&body=${encodeURIComponent(msg)}`} onClick={onShared}>
            <Smartphone /> SMS
          </a>
        </DropdownMenuItem>
        {onSendEmail ? (
          <DropdownMenuItem onSelect={onSendEmail}>
            <Send /> Pošlji po e-pošti
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem asChild>
            <a href={`mailto:${guest.email ?? ""}?subject=${encodeURIComponent(`Vabilo: ${eventTitle}`)}&body=${encodeURIComponent(msg)}`} onClick={onShared}>
              <Mail /> E-pošta (vaš program)
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onQr}>
          <QrCode /> QR koda
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={url} target="_blank" rel="noreferrer">
            <Eye /> Odpri vabilo
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Odgovor (npr. po telefonu)</DropdownMenuLabel>
        {(["yes", "maybe", "no", "pending"] as const).map((s) => (
          <DropdownMenuItem key={s} onSelect={() => onStatus(s)} disabled={guest.status === s}>
            <StatusDot status={s} /> {STATUS_META[s].label}
            {guest.status === s && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onVip}>
          <Crown /> {guest.isVip ? "Odstrani oznako VIP" : "Označi kot VIP"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onRegenerate}>
          <RefreshCw /> Nova povezava
        </DropdownMenuItem>
        <DropdownMenuItem destructive onSelect={onDelete}>
          <Trash2 /> Odstrani gosta
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GuestDetails({ guest, appUrl }: { guest: GuestRow; appUrl: string }) {
  return (
    <div className="grid gap-4 rounded-lg border border-line bg-surface p-4 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <div className="mb-1.5 text-xs font-medium text-ink-3">Osebe</div>
        <ul className="flex flex-col gap-1.5">
          {guest.attendees.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={cn("font-medium", a.attending === false && "text-ink-3 line-through")}>{a.name}</span>
              {a.isChild && (
                <span className="inline-flex items-center gap-0.5 text-xs text-ink-3">
                  <Baby className="size-3" /> otrok
                </span>
              )}
              {a.addedBy === "guest" && <span className="text-xs text-ink-3">dodal gost</span>}
              {a.seat && (
                <span className="text-xs text-pine-700">
                  {a.seat.tableName}, sedež {a.seat.seatNumber}
                </span>
              )}
              {(a.dietary.length > 0 || a.allergies) && (
                <span className="w-full text-xs text-ink-2">
                  {a.dietary.map(dietaryLabel).join(", ")}
                  {a.allergies && `${a.dietary.length ? " · " : ""}alergije: ${a.allergies}`}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-3">
        <div>
          <div className="mb-1 text-xs font-medium text-ink-3">Kontakt</div>
          {guest.email || guest.phone ? (
            <div className="flex flex-col gap-0.5">
              {guest.email && (
                <a className="hover:underline" href={`mailto:${guest.email}`}>
                  {guest.email}
                </a>
              )}
              {guest.phone && (
                <a className="hover:underline" href={`tel:${guest.phone.replace(/\s/g, "")}`}>
                  {guest.phone}
                </a>
              )}
            </div>
          ) : (
            <span className="text-ink-3">Ni vpisan</span>
          )}
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-ink-3">Osebna povezava</div>
          <code className="block truncate rounded bg-canvas px-2 py-1 font-mono text-[11.5px] text-ink-2">{inviteUrl(appUrl, guest.token)}</code>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        {guest.guestMessage && (
          <div>
            <div className="mb-1 text-xs font-medium text-ink-3">Sporočilo gosta</div>
            <p className="whitespace-pre-line rounded-md bg-pine-50/60 px-3 py-2 text-ink">{guest.guestMessage}</p>
          </div>
        )}
        {guest.claims.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-medium text-ink-3">Prinese</div>
            <div className="text-ink">{guest.claims.join(", ")}</div>
          </div>
        )}
        {guest.privateNote && (
          <div>
            <div className="mb-1 text-xs font-medium text-ink-3">Zasebna opomba (vidite samo vi)</div>
            <p className="whitespace-pre-line text-ink-2">{guest.privateNote}</p>
          </div>
        )}
        {!guest.guestMessage && !guest.claims.length && !guest.privateNote && <span className="text-ink-3">Brez sporočil in opomb.</span>}
      </div>
    </div>
  );
}

export function DietarySummary({ summary }: { summary: { counts: [string, number][]; allergies: { name: string; allergies: string }[]; total: number } }) {
  if (!summary.counts.length && !summary.allergies.length) return null;
  return (
    <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Prehranske zahteve</h2>
        <span className="text-xs text-ink-3">med potrjenimi ({summary.total})</span>
      </div>
      {summary.counts.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {summary.counts.map(([d, n]) => (
            <span key={d} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs">
              {DIETARY_OPTIONS.find((o) => o.value === d)?.label ?? d}
              <span className="font-semibold tabular">{n}</span>
            </span>
          ))}
        </div>
      )}
      {summary.allergies.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-[13px]">
          {summary.allergies.map((a, i) => (
            <li key={i}>
              <span className="font-medium">{a.name}:</span> <span className="text-ink-2">{a.allergies}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

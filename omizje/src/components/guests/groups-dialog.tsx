"use client";

import { useState, useTransition } from "react";
import { Plus, Tags, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GROUP_COLORS, groupColor } from "@/lib/constants";
import type { GuestGroup } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { createGroupAction, deleteGroupAction, updateGroupAction } from "@/server/actions/guests";

function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-1">
      {GROUP_COLORS.map((c) => (
        <button
          key={c.value}
          type="button"
          aria-label={c.label}
          aria-pressed={value === c.value}
          onClick={() => onChange(c.value)}
          className={cn("size-5 rounded-full ring-offset-2 ring-offset-surface transition-shadow", value === c.value && "ring-2 ring-ink-3")}
          style={{ background: c.dot }}
        />
      ))}
    </div>
  );
}

export function GroupsDialog({ eventId, groups, counts }: { eventId: string; groups: GuestGroup[]; counts: Record<string, number> }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("pine");
  const [pending, start] = useTransition();

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Tags /> Skupine
        </Button>
      </DialogTrigger>
      <DialogContent title="Skupine gostov" description="Npr. Družina, Prijatelji, Sodelavci. Skupine pomagajo pri pregledu in sedežnem redu.">
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            start(async () => {
              const r = await createGroupAction(eventId, { name, color });
              if (r?.ok) setName("");
              else if (r) toast.error(r.error);
            });
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ime nove skupine" maxLength={60} className="flex-1" aria-label="Ime skupine" />
          <ColorPicker value={color} onChange={setColor} />
          <Button type="submit" loading={pending} disabled={!name.trim()}>
            <Plus /> Dodaj
          </Button>
        </form>
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {groups.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-3">Še ni skupin.</li>}
          {groups.map((g) => (
            <GroupRow key={g.id} eventId={eventId} group={g} count={counts[g.id] ?? 0} />
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function GroupRow({ eventId, group, count }: { eventId: string; group: GuestGroup; count: number }) {
  const [name, setName] = useState(group.name);
  const [pending, start] = useTransition();
  const save = (patch: { name?: string; color?: string }) =>
    start(async () => {
      const r = await updateGroupAction(eventId, group.id, { name: patch.name ?? name, color: patch.color ?? group.color });
      if (r && !r.ok) {
        toast.error(r.error);
        setName(group.name);
      }
    });
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: groupColor(group.color).dot }} />
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name !== group.name && save({ name })}
        className="h-8 flex-1 border-transparent shadow-none hover:border-line focus:border-pine-500"
        aria-label="Ime skupine"
        maxLength={60}
      />
      <span className="text-xs tabular text-ink-3">{count}</span>
      <ColorPicker value={group.color} onChange={(c) => save({ color: c })} />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Izbriši skupino"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await deleteGroupAction(eventId, group.id);
            if (r?.ok) toast.success(r.message);
            else if (r) toast.error(r.error);
          })
        }
      >
        <Trash2 />
      </Button>
    </li>
  );
}

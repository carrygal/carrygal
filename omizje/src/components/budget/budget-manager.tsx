"use client";

import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, Check, MoreHorizontal, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger, Tooltip } from "@/components/ui/menu";
import { EmptyState } from "@/components/ui/misc";
import { EXPENSE_CATEGORIES, expenseCategoryLabel } from "@/lib/constants";
import type { Expense } from "@/lib/db/schema";
import { centsToInput, formatDateShort, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createExpenseAction, deleteExpenseAction, setBudgetAction, toggleExpensePaidAction, updateExpenseAction } from "@/server/actions/budget";

export function BudgetManager({
  eventId,
  budgetCents,
  currency,
  expenses,
  perPerson,
}: {
  eventId: string;
  budgetCents: number | null;
  currency: string;
  expenses: Expense[];
  perPerson: number;
}) {
  const [editing, setEditing] = useState<Expense | null>(null);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<Expense | null>(null);
  const [, start] = useTransition();
  const fmt = (c: number) => formatMoney(c, currency);

  const totals = useMemo(() => {
    let spent = 0;
    let paid = 0;
    const byCat = new Map<string, number>();
    for (const e of expenses) {
      spent += e.amountCents;
      if (e.paid) paid += e.amountCents;
      byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amountCents);
    }
    const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    return { spent, paid, unpaid: spent - paid, cats };
  }, [expenses]);

  const over = budgetCents != null && totals.spent > budgetCents;
  const maxCat = Math.max(1, ...totals.cats.map((c) => c[1]));

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string } | null>) =>
    start(async () => {
      const r = await fn();
      if (r?.ok) r.message && toast.success(r.message);
      else if (r) toast.error(r.error);
    });

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x max-sm:[&>*:nth-child(n+3)]:border-t max-sm:[&>*:nth-child(even)]:border-l">
          <div className="border-line p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-ink-3">
              Proračun <BudgetEditor eventId={eventId} budgetCents={budgetCents} />
            </div>
            <div className="mt-1.5 font-display text-[26px] leading-none tabular">{budgetCents != null ? fmt(budgetCents) : "—"}</div>
            <div className="mt-1.5 text-xs text-ink-3">{budgetCents != null ? "načrtovano" : "ni določen"}</div>
          </div>
          <div className="border-line p-4 sm:p-5">
            <div className="text-xs font-medium text-ink-3">Skupaj stroški</div>
            <div className="mt-1.5 font-display text-[26px] leading-none tabular">{fmt(totals.spent)}</div>
            <div className="mt-1.5 text-xs text-ink-3">{perPerson > 0 && totals.spent > 0 ? `${fmt(Math.round(totals.spent / perPerson))} na osebo` : `${expenses.length} postavk`}</div>
          </div>
          <div className="border-line p-4 sm:p-5">
            <div className="text-xs font-medium text-ink-3">Plačano</div>
            <div className="mt-1.5 font-display text-[26px] leading-none tabular">{fmt(totals.paid)}</div>
            <div className="mt-1.5 text-xs text-ink-3">{totals.unpaid ? `še za plačati: ${fmt(totals.unpaid)}` : "vse plačano"}</div>
          </div>
          <div className="border-line p-4 sm:p-5">
            <div className="text-xs font-medium text-ink-3">{over ? "Prekoračeno" : "Ostane"}</div>
            <div className={cn("mt-1.5 font-display text-[26px] leading-none tabular", over && "text-no")}>
              {budgetCents != null ? fmt(Math.abs(budgetCents - totals.spent)) : "—"}
            </div>
            <div className={cn("mt-1.5 flex items-center gap-1 text-xs", over ? "text-no" : "text-ink-3")}>
              {over && <AlertTriangle className="size-3" />}
              {budgetCents != null ? (over ? "nad proračunom" : `${Math.round((totals.spent / Math.max(budgetCents, 1)) * 100)} % porabljeno`) : "določite proračun"}
            </div>
          </div>
        </div>
        {budgetCents != null && budgetCents > 0 && (
          <div className="border-t border-line px-4 py-3.5 sm:px-5">
            <div className="relative h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`Porabljeno ${fmt(totals.spent)} od ${fmt(budgetCents)}`}>
              <div className="absolute inset-y-0 left-0 rounded-full bg-pine-300" style={{ width: `${Math.min(100, (totals.spent / budgetCents) * 100)}%` }} />
              <div className="absolute inset-y-0 left-0 rounded-full bg-pine-700" style={{ width: `${Math.min(100, (totals.paid / budgetCents) * 100)}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-ink-3">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-pine-700" /> Plačano
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-pine-300" /> Neplačano
              </span>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card>
          <CardHeader
            title="Stroški"
            action={
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus /> Dodaj strošek
              </Button>
            }
          />
          {expenses.length === 0 ? (
            <EmptyState compact icon={<Receipt />} title="Ni vnesenih stroškov" description="Beležite najem prostora, hrano, dekoracijo in drugo. Takoj vidite, koliko ste porabili." />
          ) : (
            <ul className="divide-y divide-line">
              {expenses.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-5 py-3">
                  <Tooltip content={e.paid ? "Označi kot neplačano" : "Označi kot plačano"}>
                    <button
                      type="button"
                      onClick={() => run(() => toggleExpensePaidAction(eventId, e.id, !e.paid))}
                      aria-pressed={e.paid}
                      aria-label={e.paid ? `${e.title}: plačano` : `${e.title}: neplačano`}
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                        e.paid ? "border-pine-700 bg-pine-700 text-white" : "border-line-strong hover:border-ink-3",
                      )}
                    >
                      {e.paid && <Check className="size-3" />}
                    </button>
                  </Tooltip>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{e.title}</div>
                    <div className="truncate text-xs text-ink-3">
                      {expenseCategoryLabel(e.category)}
                      {e.spentOn && ` · ${formatDateShort(e.spentOn, false)}`}
                      {e.paidBy && ` · plačal(a) ${e.paidBy}`}
                      {e.note && ` · ${e.note}`}
                    </div>
                  </div>
                  <div className={cn("shrink-0 text-sm tabular", !e.paid && "text-ink-2")}>{fmt(e.amountCents)}</div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Možnosti za ${e.title}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onSelect={() => setEditing(e)}>
                        <Pencil /> Uredi
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem destructive onSelect={() => setToDelete(e)}>
                        <Trash2 /> Izbriši
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="h-fit">
          <CardHeader title="Po kategorijah" />
          {totals.cats.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-3">Razčlenitev se prikaže, ko dodate stroške.</p>
          ) : (
            <ul className="flex flex-col gap-3.5 px-5 py-4">
              {totals.cats.map(([cat, cents]) => {
                const share = Math.round((cents / Math.max(totals.spent, 1)) * 100);
                return (
                  <li key={cat} title={`${expenseCategoryLabel(cat)}: ${fmt(cents)} (${share} %)`}>
                    <div className="flex items-baseline justify-between gap-3 text-[13px]">
                      <span className="truncate text-ink">{expenseCategoryLabel(cat)}</span>
                      <span className="shrink-0 tabular text-ink-2">
                        {fmt(cents)} <span className="text-ink-3">· {share} %</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full">
                      <div className="h-full rounded-r-[4px] bg-pine-600" style={{ width: `${Math.max(2, (cents / maxCat) * 100)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Dialog
        open={creating || !!editing}
        onOpenChange={(v) => {
          if (!v) {
            setCreating(false);
            setEditing(null);
          }
        }}
      >
        <DialogContent title={editing ? "Uredi strošek" : "Nov strošek"} size="md">
          {(creating || editing) && (
            <ExpenseForm
              key={editing?.id ?? "new"}
              eventId={eventId}
              item={editing}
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
        title={`Izbrišem »${toDelete?.title ?? ""}«?`}
        confirmLabel="Izbriši"
        destructive
        onConfirm={() => {
          const id = toDelete!.id;
          setToDelete(null);
          run(() => deleteExpenseAction(eventId, id));
        }}
      />
    </div>
  );
}

function BudgetEditor({ eventId, budgetCents }: { eventId: string; budgetCents: number | null }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(centsToInput(budgetCents));
  const [pending, start] = useTransition();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="rounded p-0.5 text-ink-3 hover:bg-sunken hover:text-ink" aria-label="Uredi proračun">
          <Pencil className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await setBudgetAction(eventId, value);
              if (r?.ok) {
                toast.success(r.message);
                setOpen(false);
              } else if (r) toast.error(r.error);
            });
          }}
        >
          <label htmlFor="budget" className="text-[13px] font-medium">
            Proračun (€)
          </label>
          <Input id="budget" value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder="npr. 1.500" autoFocus />
          <p className="text-xs text-ink-3">Pustite prazno, če proračuna ne želite spremljati.</p>
          <Button type="submit" size="sm" loading={pending}>
            Shrani
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function ExpenseForm({ eventId, item, onDone }: { eventId: string; item: Expense | null; onDone: () => void }) {
  const [paid, setPaid] = useState(item?.paid ?? false);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const input = {
          title: String(fd.get("title") ?? ""),
          category: String(fd.get("category") ?? "other") as never,
          amount: String(fd.get("amount") ?? ""),
          paid,
          paidBy: String(fd.get("paidBy") ?? ""),
          note: String(fd.get("note") ?? ""),
          spentOn: String(fd.get("spentOn") ?? ""),
        };
        setError(null);
        start(async () => {
          const r = item ? await updateExpenseAction(eventId, item.id, input) : await createExpenseAction(eventId, input);
          if (r?.ok) {
            toast.success(r.message ?? "Shranjeno.");
            onDone();
          } else if (r) {
            setError(r.error);
            setErrors(r.fieldErrors ?? {});
          }
        });
      }}
    >
      {error && <div className="rounded-md border border-no/20 bg-no-soft px-3 py-2 text-sm text-no">{error}</div>}
      <Field label="Opis" htmlFor="exp-title" error={errors.title?.[0]}>
        <Input id="exp-title" name="title" defaultValue={item?.title ?? ""} placeholder="npr. Najem dvorane" maxLength={140} required autoFocus />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Znesek (€)" htmlFor="exp-amount" error={errors.amount?.[0]}>
          <Input id="exp-amount" name="amount" defaultValue={centsToInput(item?.amountCents)} inputMode="decimal" placeholder="0,00" required />
        </Field>
        <Field label="Kategorija" htmlFor="exp-cat">
          <NativeSelect id="exp-cat" name="category" defaultValue={item?.category ?? "other"}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Datum" htmlFor="exp-date" optional error={errors.spentOn?.[0]}>
          <Input id="exp-date" name="spentOn" type="date" defaultValue={item?.spentOn ?? ""} />
        </Field>
        <Field label="Plačal(a)" htmlFor="exp-by" optional error={errors.paidBy?.[0]}>
          <Input id="exp-by" name="paidBy" defaultValue={item?.paidBy ?? ""} maxLength={120} />
        </Field>
      </div>
      <Field label="Opomba" htmlFor="exp-note" optional error={errors.note?.[0]}>
        <Textarea id="exp-note" name="note" rows={2} defaultValue={item?.note ?? ""} maxLength={1000} />
      </Field>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={paid} onCheckedChange={(v) => setPaid(v === true)} />
        Že plačano
      </label>
      <DialogFooter>
        <Button type="submit" loading={pending}>
          {item ? "Shrani" : "Dodaj strošek"}
        </Button>
      </DialogFooter>
    </form>
  );
}

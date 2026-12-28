"use client";

import * as React from "react";
import { Checkbox as CB, Switch as SW, Tabs as TB } from "radix-ui";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export function Checkbox({ className, ...props }: React.ComponentProps<typeof CB.Root>) {
  return (
    <CB.Root
      className={cn(
        "peer flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border border-line-strong bg-surface shadow-xs transition-colors data-[state=checked]:border-pine-700 data-[state=checked]:bg-pine-700 data-[state=indeterminate]:border-pine-700 data-[state=indeterminate]:bg-pine-700 disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CB.Indicator className="text-white">
        {props.checked === "indeterminate" ? <Minus className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}
      </CB.Indicator>
    </CB.Root>
  );
}

export function Switch({ className, ...props }: React.ComponentProps<typeof SW.Root>) {
  return (
    <SW.Root
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-line-strong transition-colors data-[state=checked]:bg-pine-600 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SW.Thumb className="pointer-events-none block size-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[17px]" />
    </SW.Root>
  );
}

/** A labelled switch row used in settings forms. Renders a hidden input so it works with FormData. */
export function SwitchField({
  name,
  label,
  description,
  defaultChecked,
  checked,
  onCheckedChange,
  disabled,
}: {
  name?: string;
  label: React.ReactNode;
  description?: React.ReactNode;
  defaultChecked?: boolean;
  checked?: boolean;
  onCheckedChange?: (v: boolean) => void;
  disabled?: boolean;
}) {
  const [inner, setInner] = React.useState(!!defaultChecked);
  const value = checked ?? inner;
  const id = React.useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <div className="text-sm font-medium text-ink">{label}</div>
        {description && <div className="mt-0.5 text-[13px] leading-relaxed text-ink-2">{description}</div>}
      </label>
      <Switch
        id={id}
        checked={value}
        disabled={disabled}
        onCheckedChange={(v) => {
          setInner(v);
          onCheckedChange?.(v);
        }}
      />
      {name && <input type="hidden" name={name} value={value ? "on" : "off"} />}
    </div>
  );
}

export const Tabs = TB.Root;
export function TabsList({ className, ...props }: React.ComponentProps<typeof TB.List>) {
  return <TB.List className={cn("inline-flex items-center gap-1 rounded-md bg-sunken p-0.5", className)} {...props} />;
}
export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TB.Trigger>) {
  return (
    <TB.Trigger
      className={cn(
        "inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] px-2.5 text-[13px] font-medium text-ink-2 transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-sm [&_svg]:size-3.5",
        className,
      )}
      {...props}
    />
  );
}
export const TabsContent = TB.Content;

/** Segmented control (radio group look) */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "md",
  name,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; icon?: React.ReactNode }[];
  className?: string;
  size?: "sm" | "md";
  name?: string;
}) {
  return (
    <div role="radiogroup" className={cn("inline-flex items-center gap-0.5 rounded-md bg-sunken p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-[6px] px-2.5 font-medium text-ink-2 transition-colors hover:text-ink aria-checked:bg-surface aria-checked:text-ink aria-checked:shadow-sm [&_svg]:size-3.5",
            size === "sm" ? "h-7 text-xs" : "h-8 text-[13px]",
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
      {name && <input type="hidden" name={name} value={value} />}
    </div>
  );
}

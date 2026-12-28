import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[11.5px] font-medium leading-4 [&_svg]:size-3",
  {
    variants: {
      tone: {
        neutral: "bg-sunken text-ink-2",
        outline: "border border-line-strong text-ink-2",
        yes: "bg-yes-soft text-yes",
        no: "bg-no-soft text-no",
        maybe: "bg-maybe-soft text-maybe",
        idle: "bg-idle-soft text-idle",
        pine: "bg-pine-50 text-pine-700",
        clay: "bg-clay-50 text-clay-700",
        dark: "bg-ink text-white",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

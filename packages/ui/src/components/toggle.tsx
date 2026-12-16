import { Toggle as TogglePrimitive } from "@ui-sdk/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type * as React from "react";

/** Chip-style toggle: pressed = dark pill, like the day tabs on the Place detail page. */
const toggleVariants = cva(
  "group/toggle focus-visible:ring-ring/40 aria-invalid:border-destructive inline-flex items-center justify-center gap-1 rounded-full border text-[13px] font-bold whitespace-nowrap transition-colors outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-border bg-card text-foreground hover:bg-secondary aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:border-transparent",
        soft: "border-border bg-card text-foreground hover:bg-secondary aria-pressed:bg-primary-soft aria-pressed:text-primary-ink aria-pressed:border-primary",
      },
      size: {
        default: "h-9 min-w-9 px-3.5",
        sm: "h-8 min-w-8 px-3 text-xs",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<typeof TogglePrimitive> & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };

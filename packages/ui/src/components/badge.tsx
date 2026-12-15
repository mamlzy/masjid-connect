import { mergeProps, renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type * as React from "react";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1 rounded-full border border-transparent px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3.5",
  {
    variants: {
      variant: {
        default: "bg-primary-soft text-primary-ink",
        /** Emas: hanya untuk Terverifikasi dan Lencana. */
        terverifikasi: "bg-gold-soft text-gold",
        /** Usulan yang belum terverifikasi: redup, garis putus-putus. */
        usulan: "border-dashed border-muted-foreground text-muted-foreground",
        outline: "border-border bg-card text-foreground",
        destructive: "bg-destructive/10 text-destructive",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: React.ComponentProps<"span"> & { render?: RenderProp } & VariantProps<typeof badgeVariants>) {
  return renderElement(
    "span",
    mergeProps(
      { "data-slot": "badge", "data-variant": variant },
      { className: cn(badgeVariants({ variant }), className) },
      props,
    ),
    render,
  );
}

export { Badge, badgeVariants };

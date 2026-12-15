import { mergeProps, renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import { cn } from "cn";
import type * as React from "react";

/** Fixed bottom navigation bar for the mobile-first app shell. */
function BottomNav({ className, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav
      data-slot="bottom-nav"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]",
        className,
      )}
      {...props}
    />
  );
}

function BottomNavList({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="bottom-nav-list"
      className={cn("mx-auto flex max-w-lg justify-around px-1.5 pt-2 pb-3", className)}
      {...props}
    />
  );
}

/**
 * One tab. Pass the router's link element through `render`, e.g.
 * `render={<Link to="/peta" />}`. The active tab is styled from `aria-current="page"`
 * (or `data-status="active"`, which TanStack Router's Link sets).
 */
function BottomNavItem({
  className,
  icon,
  label,
  render,
  ...props
}: Omit<React.ComponentProps<"a">, "children"> & {
  icon: React.ReactNode;
  label: string;
  render?: RenderProp;
}) {
  return (
    <li className="flex">
      {renderElement(
        "a",
        mergeProps(
          {
            "data-slot": "bottom-nav-item",
            className: cn(
              "group/nav grid w-16 justify-items-center gap-1 rounded-md text-[11px] font-semibold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/40 aria-[current=page]:text-primary-ink data-[status=active]:text-primary-ink",
              className,
            ),
            children: (
              <>
                <span
                  aria-hidden
                  className="group-aria-[current=page]/nav:bg-primary-soft group-data-[status=active]/nav:bg-primary-soft grid place-items-center rounded-full px-4 py-1 transition-colors [&>svg]:size-5"
                >
                  {icon}
                </span>
                <span>{label}</span>
              </>
            ),
          },
          props,
        ),
        render,
      )}
    </li>
  );
}

export { BottomNav, BottomNavItem, BottomNavList };

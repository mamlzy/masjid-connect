import { cn } from "@workspace/ui/lib/utils";
import { useId } from "react";

/**
 * Thin geometric ornament (eight-pointed star). Only for headers and empty screens.
 * Place it inside a `relative` element; its color follows `currentColor`.
 */
export function Ornament({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 size-full opacity-[0.09]", className)}
    >
      <defs>
        <pattern id={id} width="44" height="44" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            <rect x="12" y="12" width="20" height="20" />
            <rect x="12" y="12" width="20" height="20" transform="rotate(45 22 22)" />
            <circle cx="22" cy="22" r="4" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

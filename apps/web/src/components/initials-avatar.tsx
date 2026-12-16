import { cn } from "@workspace/ui/lib/utils";

/** Up to two initials from a nama tampilan ("Abu Hasan" → "AH"). */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : [words[0] ?? "?"];
  return letters
    .map((k) => Array.from(k ?? "")[0] ?? "")
    .join("")
    .toUpperCase();
}

/**
 * Initials avatar: for Pengguna (the Google photo is never shown), and for Pemateri
 * where space is tight.
 */
export function InitialsAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-primary-soft text-primary-ink grid size-10 shrink-0 place-items-center rounded-full font-extrabold",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

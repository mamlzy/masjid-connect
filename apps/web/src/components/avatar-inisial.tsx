import { cn } from "@workspace/ui/lib/utils";

/** Up to two initials from a nama tampilan ("Abu Hasan" → "AH"). */
function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean);
  const huruf = kata.length > 1 ? [kata[0], kata.at(-1)] : [kata[0] ?? "?"];
  return huruf
    .map((k) => Array.from(k ?? "")[0] ?? "")
    .join("")
    .toUpperCase();
}

/**
 * Initials avatar: for Pengguna (the Google photo is never shown), and for Pemateri
 * where space is tight.
 */
export function AvatarInisial({ nama, className }: { nama: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-primary-soft text-primary-ink grid size-10 shrink-0 place-items-center rounded-full font-extrabold",
        className,
      )}
    >
      {inisial(nama)}
    </span>
  );
}

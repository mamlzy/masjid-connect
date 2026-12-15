/** Up to two initials from a nama tampilan ("Abu Hasan" → "AH"). */
function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean);
  const huruf = kata.length > 1 ? [kata[0], kata.at(-1)] : [kata[0] ?? "?"];
  return huruf
    .map((k) => Array.from(k ?? "")[0] ?? "")
    .join("")
    .toUpperCase();
}

/** Pengguna avatar. The Google photo is never shown; only initials. */
export function AvatarInisial({ nama, className }: { nama: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`bg-primary-soft text-primary-ink grid size-10 shrink-0 place-items-center rounded-full font-extrabold ${className ?? ""}`}
    >
      {inisial(nama)}
    </span>
  );
}

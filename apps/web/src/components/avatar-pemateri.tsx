import { cn } from "@workspace/ui/lib/utils";

type Gender = "pria" | "wanita";

const WARNA_WAJAH = { fill: "light-dark(#e9d6bf, #cdb89f)" };

/**
 * Placeholder foto Pemateri sesuai gender: siluet berpeci (pria) atau berhijab (wanita).
 * Untuk tempat sempit, pakai `AvatarInisial`.
 */
export function AvatarPemateri({
  gender,
  className,
  label,
}: {
  gender: Gender;
  className?: string;
  /** Teks alternatif; kosongkan bila nama sudah tertulis di sebelahnya. */
  label?: string;
}) {
  return (
    <span
      className={cn("block size-7 shrink-0 overflow-hidden rounded-full", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg viewBox="0 0 40 40" className="block size-full">
        <rect width="40" height="40" className="fill-primary-soft" />
        {gender === "wanita" ? (
          <>
            <path d="M6 41c0-8.5 6-13.5 14-13.5S34 32.5 34 41z" className="fill-primary" />
            <path
              d="M10.5 22c0-7 4.2-12 9.5-12s9.5 5 9.5 12c0 4-2 7.5-4.5 8.5h-10C12.5 29.5 10.5 26 10.5 22z"
              className="fill-primary-ink"
            />
            <ellipse cx="20" cy="20.5" rx="5.2" ry="6.2" style={WARNA_WAJAH} />
          </>
        ) : (
          <>
            <path d="M7 41c0-8 5.8-12.5 13-12.5S33 33 33 41z" className="fill-primary" />
            <circle cx="20" cy="19" r="7" style={WARNA_WAJAH} />
            <path d="M12.8 15.6c0-3.4 3.2-5.3 7.2-5.3s7.2 1.9 7.2 5.3v.9H12.8z" fill="#1e2823" />
          </>
        )}
      </svg>
    </span>
  );
}

/** Avatar inisial untuk tempat sempit (tumpukan Pemateri) dan untuk Pengguna. */
export function AvatarInisial({ nama, className }: { nama: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-primary-soft text-primary-ink ring-card grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-extrabold ring-2",
        className,
      )}
    >
      {inisial(nama)}
    </span>
  );
}

/** "Ahmad Fauzan" -> "AF", "Nurul" -> "N". */
export function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean);
  const huruf = kata.length > 1 ? [kata[0]!, kata.at(-1)!] : kata;
  return huruf.map((k) => k[0]!.toUpperCase()).join("");
}

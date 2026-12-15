import type { LucideIcon } from "lucide-react";

/** Keadaan kosong sebuah bagian panel Admin. */
export function KosongAdmin({ ikon: Ikon, teks }: { ikon: LucideIcon; teks: string }) {
  return (
    <div className="text-muted-foreground grid justify-items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center">
      <Ikon className="size-8" />
      <p className="font-bold">{teks}</p>
    </div>
  );
}

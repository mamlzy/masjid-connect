import { useQuery } from "@tanstack/react-query";
import { cn } from "@workspace/ui/lib/utils";
import { PencilLine } from "lucide-react";

import {
  TombolKonfirmasi,
  useRingkasanKonfirmasi,
} from "@/components/konfirmasi/tombol-konfirmasi";
import { orpc } from "@/lib/orpc";
import type { UsulanEditRingkas } from "@/lib/usulan-edit";

/** Usulan Edit yang menunggu Konfirmasi untuk sebuah Tempat (dan Kajian-nya) atau satu Kajian. */
export function useUsulanEdit(target: { tempatId: string } | { kajianId: string }) {
  const { data } = useQuery(orpc.usulanEdit.daftar.queryOptions({ input: target }));
  return data ?? [];
}

/**
 * Catatan "Ada usulan perubahan: …" di samping data lama yang masih berlaku, dengan
 * tombol Konfirmasi. Data baru diterapkan setelah usulan ini Terverifikasi.
 */
export function CatatanUsulanEdit({
  daftar,
  className,
}: {
  daftar: UsulanEditRingkas[];
  className?: string;
}) {
  const konfirmasi = useRingkasanKonfirmasi(
    "edit_proposal",
    daftar.map((u) => u.id),
  );
  if (!daftar.length) return null;
  return (
    <div className={cn("grid gap-2", className)}>
      {daftar.map((u) => {
        const ringkasan = konfirmasi.get(u.id);
        return (
          <section
            key={u.id}
            aria-label="Usulan perubahan"
            className="border-border bg-muted/60 grid gap-1.5 rounded-xl border border-dashed p-2.5 text-xs"
          >
            <p className="flex items-center gap-1.5 font-bold">
              <PencilLine className="size-3.5 shrink-0" />
              {u.berhenti
                ? "Ada usulan: kajian ini sudah tidak diadakan lagi"
                : "Ada usulan perubahan:"}
            </p>
            {u.rincian.length ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
                {u.rincian.map((r) => (
                  <div key={r.label} className="contents">
                    <dt className="text-muted-foreground font-semibold">{r.label}</dt>
                    <dd>
                      {r.lama ? <s className="text-muted-foreground mr-1">{r.lama}</s> : null}
                      <b>{r.baru ?? "(dikosongkan)"}</b>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <p className="text-muted-foreground">
              Data lama berlaku sampai usulan ini terverifikasi.
            </p>
            {ringkasan ? (
              <TombolKonfirmasi
                jenis="edit_proposal"
                ringkasan={ringkasan}
                judul="Usulan ini benar?"
              />
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

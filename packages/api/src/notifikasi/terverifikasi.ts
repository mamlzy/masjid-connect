import { kajian, perubahan, tempat } from "@workspace/db";
import { eq } from "drizzle-orm";

import type { JenisTarget, Tx } from "../konfirmasi/target.ts";
import { antrekan } from "./antrean.ts";

const NAMA_PERUBAHAN = { libur: "Libur", ganti_pemateri: "Ganti Pemateri", ganti_jam: "Ganti jam" };

/** Nama Usulan untuk isi notifikasi dan halaman tujuannya, per jenis target Konfirmasi. */
const USULAN: Record<JenisTarget, (tx: Tx, id: string) => Promise<{ nama: string; url: string }>> =
  {
    async kajian(tx, id) {
      const [k] = await tx.select({ judul: kajian.judul }).from(kajian).where(eq(kajian.id, id));
      return { nama: `Kajian “${k!.judul}”`, url: `/kajian/${id}` };
    },
    async tempat(tx, id) {
      const [t] = await tx.select({ nama: tempat.nama }).from(tempat).where(eq(tempat.id, id));
      return { nama: `Tempat “${t!.nama}”`, url: `/tempat/${id}` };
    },
    async perubahan(tx, id) {
      const [p] = await tx
        .select({ jenis: perubahan.jenis, kajianId: kajian.id, judul: kajian.judul })
        .from(perubahan)
        .innerJoin(kajian, eq(perubahan.kajianId, kajian.id))
        .where(eq(perubahan.id, id));
      return {
        nama: `Perubahan “${NAMA_PERUBAHAN[p!.jenis]} · ${p!.judul}”`,
        url: `/kajian/${p!.kajianId}`,
      };
    },
  };

/** Antrekan "Usulanmu Terverifikasi" untuk pengusulnya. Dipanggil dari `ubahStatus`. */
export async function kabarkanTerverifikasi(
  tx: Tx,
  jenis: JenisTarget,
  target: { id: string; pengusulId: string | null },
): Promise<void> {
  if (!target.pengusulId) return;
  const { nama, url } = await USULAN[jenis](tx, target.id);
  await antrekan(tx, [
    {
      penggunaId: target.pengusulId,
      jenis: "terverifikasi",
      kunci: `terverifikasi:${jenis}:${target.id}`,
      judul: "Usulanmu Terverifikasi",
      isi: `${nama} kini Terverifikasi. Terima kasih atas kontribusimu!`,
      url,
    },
  ]);
}

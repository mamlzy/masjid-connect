import { ikutiPemateri, kajian, kajianPemateri, pemateri, tempat } from "@workspace/db";
import { and, asc, eq } from "drizzle-orm";

import { namaPemateri, teksJadwal } from "../bagikan/teks.ts";
import type { Tx } from "../konfirmasi/target.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PEMATERI_TAMPIL } from "../tampil.ts";
import { antrekan } from "./antrean.ts";

/**
 * Antrekan "Kajian baru" untuk pengikut Pemateri tetap Kajian ini (bukan pengikut
 * Tempat), kecuali pengusulnya. Kajian yang tidak tampil (misal Usulan akun Ditahan)
 * tidak dikabarkan. Dipanggil di dalam transaksi yang menyimpan Kajian.
 */
export async function kabarkanKajianBaru(tx: Tx, kajianId: string): Promise<void> {
  const [k] = await tx
    .select({
      judul: kajian.judul,
      pola: kajian.pola,
      waktu: kajian.waktu,
      pengusulId: kajian.pengusulId,
      tempat: tempat.nama,
      zona: tempat.zonaWaktu,
    })
    .from(kajian)
    .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
    .where(and(eq(kajian.id, kajianId), KAJIAN_DAN_TEMPAT_TAMPIL));
  if (!k) return;

  // Per pengikut: Pemateri pertama (urutan Kajian) yang dia ikuti.
  const baris = await tx
    .select({ penggunaId: ikutiPemateri.penggunaId, pemateri })
    .from(kajianPemateri)
    .innerJoin(pemateri, eq(kajianPemateri.pemateriId, pemateri.id))
    .innerJoin(ikutiPemateri, eq(ikutiPemateri.pemateriId, pemateri.id))
    .where(and(eq(kajianPemateri.kajianId, kajianId), PEMATERI_TAMPIL))
    .orderBy(asc(kajianPemateri.urutan));
  const diikuti = new Map<string, string>();
  for (const b of baris) {
    if (b.penggunaId === k.pengusulId || diikuti.has(b.penggunaId)) continue;
    diikuti.set(b.penggunaId, namaPemateri(b.pemateri));
  }

  const isi = `${k.judul} · ${teksJadwal(k.pola, k.waktu, k.zona)} · ${k.tempat}`;
  await antrekan(
    tx,
    [...diikuti].map(([penggunaId, nama]) => ({
      penggunaId,
      jenis: "kajian_baru" as const,
      kunci: `kajian_baru:${kajianId}`,
      judul: `Kajian baru: ${nama}`,
      isi,
      url: `/kajian/${kajianId}`,
    })),
  );
}

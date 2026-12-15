import {
  kajian,
  kajianPemateri,
  KOLOM_DIKOREKSI,
  pemateri,
  tempat,
  usulanEdit,
  type KolomDikoreksi,
  type NilaiBaruKajian,
  type NilaiBaruTempat,
} from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

import type { Tx } from "../konfirmasi/target.ts";
import { zonaWaktuDariKoordinat } from "../osm/zona-waktu.ts";

/**
 * Terapkan Usulan Edit yang baru Terverifikasi (lewat Konfirmasi atau Admin) ke Kajian
 * atau Tempat-nya. Kajian yang sudah Ditolak/Berhenti tidak diubah lagi.
 */
export async function terapkanUsulanEdit(tx: Tx, id: string): Promise<void> {
  const [row] = await tx.select().from(usulanEdit).where(eq(usulanEdit.id, id));
  if (!row) return;
  if (row.kajianId) await terapkanKeKajian(tx, row.kajianId, row.nilaiBaru as NilaiBaruKajian);
  if (row.tempatId) await terapkanKeTempat(tx, row.tempatId, row.nilaiBaru as NilaiBaruTempat);
}

async function terapkanKeKajian(tx: Tx, kajianId: string, nilai: NilaiBaruKajian) {
  const [k] = await tx
    .select({ status: kajian.status })
    .from(kajian)
    .where(eq(kajian.id, kajianId))
    .for("update");
  if (!k || (k.status !== "usulan" && k.status !== "terverifikasi")) return;

  if (nilai.berhenti) {
    await tx.update(kajian).set({ status: "berhenti" }).where(eq(kajian.id, kajianId));
    return;
  }
  const { pemateri: daftarPemateri, ...kolom } = nilai;
  const set: Partial<typeof kajian.$inferInsert> = { ...kolom };
  if (kolom.pola) set.jenis = kolom.pola.jenis === "sekali" ? "sekali" : "rutin";
  if (Object.keys(set).length) await tx.update(kajian).set(set).where(eq(kajian.id, kajianId));

  if (daftarPemateri) {
    // Pemateri yang sudah digabung Admin sejak usulan dibuat diganti tujuannya.
    const tujuan = new Map(
      (daftarPemateri.length
        ? await tx
            .select({ id: pemateri.id, digabungKe: pemateri.digabungKe })
            .from(pemateri)
            .where(inArray(pemateri.id, daftarPemateri))
        : []
      ).map((p) => [p.id, p.digabungKe ?? p.id]),
    );
    const ids = [...new Set(daftarPemateri.flatMap((id) => tujuan.get(id) ?? []))];
    await tx.delete(kajianPemateri).where(eq(kajianPemateri.kajianId, kajianId));
    if (ids.length) {
      await tx
        .insert(kajianPemateri)
        .values(ids.map((pemateriId, urutan) => ({ kajianId, pemateriId, urutan })));
    }
    // Pemateri menjadi Terverifikasi begitu salah satu Kajian-nya Terverifikasi.
    if (k.status === "terverifikasi" && ids.length) {
      await tx
        .update(pemateri)
        .set({ status: "terverifikasi" })
        .where(and(eq(pemateri.status, "usulan"), inArray(pemateri.id, ids)));
    }
  }
}

async function terapkanKeTempat(tx: Tx, tempatId: string, nilai: NilaiBaruTempat) {
  const [t] = await tx
    .select({ status: tempat.status, kolomDikoreksi: tempat.kolomDikoreksi })
    .from(tempat)
    .where(eq(tempat.id, tempatId))
    .for("update");
  if (!t || t.status === "ditolak") return;

  const { lokasi, ...kolom } = nilai;
  const set: Partial<typeof tempat.$inferInsert> = { ...kolom };
  if (lokasi) {
    set.lokasi = { x: lokasi.lng, y: lokasi.lat };
    const zona = zonaWaktuDariKoordinat(lokasi.lat, lokasi.lng);
    if (zona) set.zonaWaktu = zona;
  }
  // Kolom yang dikoreksi Pengguna tidak ditimpa impor OSM berikutnya.
  const dikoreksi = KOLOM_DIKOREKSI.filter((k: KolomDikoreksi) => k in nilai);
  set.kolomDikoreksi = [...new Set([...t.kolomDikoreksi, ...dikoreksi])];
  await tx.update(tempat).set(set).where(eq(tempat.id, tempatId));
}

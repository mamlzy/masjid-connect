import { tempat } from "@workspace/db";
import { and, asc, count, eq } from "drizzle-orm";

import { NAMA_JENIS_TEMPAT } from "../bagikan/teks.ts";
import { hitungKonfirmasi, ubahStatus } from "../konfirmasi/verifikasi.ts";
import { TEMPAT_TAMPIL } from "../tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

/** Usulan Tempat (drop pin) yang tampil ke publik, jadi bukan milik akun Ditahan. */
const MENUNGGU = and(eq(tempat.status, "usulan"), TEMPAT_TAMPIL);

export const antreanTempat: JenisAntrean = {
  label: "Tempat",

  async hitung(db) {
    const [r] = await db.select({ n: count() }).from(tempat).where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select()
      .from(tempat)
      .where(MENUNGGU)
      .orderBy(asc(tempat.dibuatPada), asc(tempat.id))
      .limit(batas);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const konfirmasi = await hitungKonfirmasi(db, "tempat", ids);
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.pengusulId),
    );

    return rows.map((t) => ({
      id: t.id,
      judul: t.nama,
      subjudul: NAMA_JENIS_TEMPAT[t.jenis],
      rincian: [
        ...(t.alamat ? [{ label: "Patokan", nilai: t.alamat }] : []),
        { label: "Koordinat", nilai: `${t.lokasi.y.toFixed(6)}, ${t.lokasi.x.toFixed(6)}` },
        { label: "Zona waktu", nilai: t.zonaWaktu },
      ],
      tautan: { label: "Lihat Tempat", href: `/tempat/${t.id}` },
      pengusul: (t.pengusulId && pengusul.get(t.pengusulId)) || null,
      konfirmasi: konfirmasi.get(t.id)!,
      dibuatPada: t.dibuatPada.toISOString(),
    }));
  },

  /** Lewat `ubahStatus`, jadi Ditolak ikut dihitung untuk Ditahan. */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, tempat, id);
    await ubahStatus(tx, "tempat", target, keputusan === "setujui" ? "terverifikasi" : "ditolak");
  },
};

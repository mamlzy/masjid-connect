import { kajian, kajianPemateri, pemateri, tempat } from "@workspace/db";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { namaPemateri, teksJadwal } from "../bagikan/teks.ts";
import { ubahStatus, hitungKonfirmasi } from "../konfirmasi/verifikasi.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL } from "../tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

const NAMA_AUDIENS = { umum: "Umum", muslimah: "Khusus muslimah", ikhwan: "Khusus ikhwan" };

/** Usulan Kajian yang tampil ke publik (bukan milik akun Ditahan, Tempat-nya tampil). */
const MENUNGGU = and(eq(kajian.status, "usulan"), KAJIAN_DAN_TEMPAT_TAMPIL);

export const antreanKajian: JenisAntrean = {
  label: "Kajian",

  async hitung(db) {
    const [r] = await db
      .select({ n: count() })
      .from(kajian)
      .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
      .where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select({ kajian, tempat: { nama: tempat.nama, zonaWaktu: tempat.zonaWaktu } })
      .from(kajian)
      .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
      .where(MENUNGGU)
      .orderBy(asc(kajian.dibuatPada), asc(kajian.id))
      .limit(batas);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.kajian.id);

    const relasi = await db
      .select({ kajianId: kajianPemateri.kajianId, pemateri })
      .from(kajianPemateri)
      .innerJoin(pemateri, eq(kajianPemateri.pemateriId, pemateri.id))
      .where(inArray(kajianPemateri.kajianId, ids))
      .orderBy(asc(kajianPemateri.urutan));
    const pemateriKajian = new Map<string, string[]>();
    for (const r of relasi) {
      const nama = namaPemateri(r.pemateri) + (r.pemateri.status === "usulan" ? " (baru)" : "");
      pemateriKajian.set(r.kajianId, [...(pemateriKajian.get(r.kajianId) ?? []), nama]);
    }

    const konfirmasi = await hitungKonfirmasi(db, "kajian", ids);
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.kajian.pengusulId),
    );

    return rows.map(({ kajian: k, tempat: t }) => {
      const daftarPemateri = pemateriKajian.get(k.id);
      const rincian = [
        { label: "Jadwal", nilai: teksJadwal(k.pola, k.waktu, t.zonaWaktu) },
        ...(daftarPemateri ? [{ label: "Pemateri", nilai: daftarPemateri.join(", ") }] : []),
        ...(k.tema ? [{ label: "Tema", nilai: k.tema }] : []),
        { label: "Audiens", nilai: NAMA_AUDIENS[k.audiens] },
        ...(k.linkLive ? [{ label: "Link live", nilai: k.linkLive }] : []),
        ...(k.catatan ? [{ label: "Catatan", nilai: k.catatan }] : []),
      ];
      return {
        id: k.id,
        judul: k.judul,
        subjudul: t.nama,
        rincian,
        tautan: { label: "Lihat Kajian", href: `/kajian/${k.id}` },
        pengusul: (k.pengusulId && pengusul.get(k.pengusulId)) || null,
        konfirmasi: konfirmasi.get(k.id)!,
        dibuatPada: k.dibuatPada.toISOString(),
      };
    });
  },

  /** Lewat `ubahStatus`, jadi Pemateri baru ikut Terverifikasi dan Ditolak dihitung untuk Ditahan. */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, kajian, id);
    await ubahStatus(tx, "kajian", target, keputusan === "setujui" ? "terverifikasi" : "ditolak");
  },
};

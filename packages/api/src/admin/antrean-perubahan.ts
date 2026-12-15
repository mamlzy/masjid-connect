import { kajian, pemateri, perubahan, tempat } from "@workspace/db";
import { hitungSesi } from "@workspace/jadwal";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { formatTanggalPanjang, namaPemateri, teksJadwal } from "../bagikan/teks.ts";
import { hitungKonfirmasi, ubahStatus } from "../konfirmasi/verifikasi.ts";
import { bukanUsulanDitahan, KAJIAN_DAN_TEMPAT_TAMPIL } from "../tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

const NAMA_JENIS = { libur: "Libur", ganti_pemateri: "Ganti Pemateri", ganti_jam: "Ganti jam" };

/** Usulan Perubahan yang tampil ke publik: bukan milik akun Ditahan, Kajian dan Tempat-nya tampil. */
const MENUNGGU = and(
  eq(perubahan.status, "usulan"),
  bukanUsulanDitahan(perubahan),
  KAJIAN_DAN_TEMPAT_TAMPIL,
);

export const antreanPerubahan: JenisAntrean = {
  label: "Perubahan",

  async hitung(db) {
    const [r] = await db
      .select({ n: count() })
      .from(perubahan)
      .innerJoin(kajian, eq(perubahan.kajianId, kajian.id))
      .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
      .where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select({
        perubahan,
        kajian: { judul: kajian.judul, pola: kajian.pola, waktu: kajian.waktu },
        tempat: { id: tempat.id, nama: tempat.nama, lokasi: tempat.lokasi, zona: tempat.zonaWaktu },
      })
      .from(perubahan)
      .innerJoin(kajian, eq(perubahan.kajianId, kajian.id))
      .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
      .where(MENUNGGU)
      .orderBy(asc(perubahan.dibuatPada), asc(perubahan.id))
      .limit(batas);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.perubahan.id);

    // Pemateri pengganti, termasuk yang baru diusulkan bersama Perubahan ini.
    const idPemateri = [...new Set(rows.flatMap((r) => r.perubahan.pemateri ?? []))];
    const daftarPemateri = new Map(
      (idPemateri.length
        ? await db.select().from(pemateri).where(inArray(pemateri.id, idPemateri))
        : []
      ).map((p) => [p.id, namaPemateri(p) + (p.status === "usulan" ? " (baru)" : "")]),
    );

    const konfirmasi = await hitungKonfirmasi(db, "perubahan", ids);
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.perubahan.pengusulId),
    );

    return rows.map(({ perubahan: p, kajian: k, tempat: t }) => {
      const [sesi] = hitungSesi({
        kajian: { pola: k.pola, waktu: k.waktu, pemateri: [] },
        tempat: { lng: t.lokasi.x, lat: t.lokasi.y, zonaWaktu: t.zona },
        rentang: { dari: p.tanggal, sampai: p.tanggal },
      });
      const jamSemula = sesi ? `${sesi.perkiraan ? "~" : ""}${sesi.jamMulai} ${t.zona}` : null;
      const isi =
        p.jenis === "ganti_pemateri"
          ? `Ganti Pemateri: ${(p.pemateri ?? []).map((id) => daftarPemateri.get(id) ?? "?").join(", ")}`
          : p.jenis === "ganti_jam"
            ? `Ganti jam: ${p.jam} ${t.zona}`
            : "Libur";
      return {
        id: p.id,
        judul: `${NAMA_JENIS[p.jenis]} · ${k.judul}`,
        subjudul: t.nama,
        rincian: [
          { label: "Perubahan", nilai: isi },
          {
            label: "Sesi",
            nilai: formatTanggalPanjang(p.tanggal) + (jamSemula ? ` · ${jamSemula}` : ""),
          },
          { label: "Jadwal biasa", nilai: teksJadwal(k.pola, k.waktu, t.zona) },
        ],
        tautan: { label: "Lihat Sesi", href: `/tempat/${t.id}?tanggal=${p.tanggal}` },
        pengusul: (p.pengusulId && pengusul.get(p.pengusulId)) || null,
        konfirmasi: konfirmasi.get(p.id)!,
        dibuatPada: p.dibuatPada.toISOString(),
      };
    });
  },

  /** Lewat `ubahStatus`: Ditolak dihitung untuk Ditahan, Terverifikasi dikabarkan (#22). */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, perubahan, id);
    await ubahStatus(
      tx,
      "perubahan",
      target,
      keputusan === "setujui" ? "terverifikasi" : "ditolak",
    );
  },
};

import {
  kajian,
  kajianPemateri,
  pemateri,
  tempat,
  usulanEdit,
  type Db,
  type NilaiBaruKajian,
  type NilaiBaruTempat,
} from "@workspace/db";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { NAMA_JENIS_TEMPAT, namaPemateri, teksJadwal } from "../bagikan/teks.ts";
import type { Tx } from "../konfirmasi/target.ts";

export const NAMA_FASILITAS = {
  parkir_motor: "Parkir motor",
  parkir_mobil: "Parkir mobil",
  area_akhwat: "Area akhwat",
  ac: "AC",
  tempat_wudhu: "Tempat wudhu",
} as const;

const NAMA_AUDIENS = { umum: "Umum", muslimah: "Khusus muslimah", ikhwan: "Khusus ikhwan" };

/** Satu kolom yang diusulkan berubah, sebagai teks siap tampil. null = kosong. */
export const RincianUsulanEditSchema = z.object({
  label: z.string(),
  lama: z.string().nullable(),
  baru: z.string().nullable(),
});
export type RincianUsulanEdit = z.infer<typeof RincianUsulanEditSchema>;

export interface RingkasanUsulanEdit {
  target: { jenis: "kajian" | "tempat"; id: string };
  /** Judul Kajian atau nama Tempat yang diedit. */
  namaTarget: string;
  tempat: { id: string; nama: string };
  /** Usulan bahwa Kajian sudah tidak ada (→ Berhenti). */
  berhenti: boolean;
  rincian: RincianUsulanEdit[];
}

type BarisUsulanEdit = typeof usulanEdit.$inferSelect;

const koordinat = (l: { lat: number; lng: number }) => `${l.lat.toFixed(6)}, ${l.lng.toFixed(6)}`;

/** Jarak kasar dalam meter antara dua titik (cukup untuk "dipindah ±120 m"). */
function jarakMeter(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

const daftarFasilitas = (f: (keyof typeof NAMA_FASILITAS)[]) =>
  f.length ? f.map((x) => NAMA_FASILITAS[x]).join(", ") : null;

/**
 * Ringkasan Usulan Edit: kolom yang diusulkan berubah, dengan nilai saat ini dan nilai
 * usulannya. Data saat ini dibaca ulang, jadi ringkasan selalu dibandingkan dengan data
 * yang berlaku sekarang.
 */
export async function ringkasUsulanEdit(
  db: Db | Tx,
  rows: BarisUsulanEdit[],
): Promise<Map<string, RingkasanUsulanEdit>> {
  const hasil = new Map<string, RingkasanUsulanEdit>();
  if (!rows.length) return hasil;

  const idKajian = [...new Set(rows.flatMap((r) => (r.kajianId ? [r.kajianId] : [])))];
  const idTempat = [...new Set(rows.flatMap((r) => (r.tempatId ? [r.tempatId] : [])))];

  const daftarKajian = new Map(
    (idKajian.length
      ? await db
          .select({ kajian, tempat: { id: tempat.id, nama: tempat.nama, zona: tempat.zonaWaktu } })
          .from(kajian)
          .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
          .where(inArray(kajian.id, idKajian))
      : []
    ).map((r) => [r.kajian.id, r]),
  );
  const daftarTempat = new Map(
    (idTempat.length ? await db.select().from(tempat).where(inArray(tempat.id, idTempat)) : []).map(
      (t) => [t.id, t],
    ),
  );

  // Pemateri tetap saat ini dan Pemateri yang diusulkan.
  const pemateriSekarang = new Map<string, string[]>();
  if (idKajian.length) {
    for (const r of await db
      .select({ kajianId: kajianPemateri.kajianId, pemateri })
      .from(kajianPemateri)
      .innerJoin(pemateri, eq(kajianPemateri.pemateriId, pemateri.id))
      .where(inArray(kajianPemateri.kajianId, idKajian))
      .orderBy(asc(kajianPemateri.urutan))) {
      const list = pemateriSekarang.get(r.kajianId) ?? [];
      list.push(namaPemateri(r.pemateri));
      pemateriSekarang.set(r.kajianId, list);
    }
  }
  const idPemateri = [
    ...new Set(
      rows.flatMap((r) => (r.kajianId && "pemateri" in r.nilaiBaru && r.nilaiBaru.pemateri) || []),
    ),
  ];
  const namaPemateriUsulan = new Map(
    (idPemateri.length
      ? await db.select().from(pemateri).where(inArray(pemateri.id, idPemateri))
      : []
    ).map((p) => [p.id, namaPemateri(p) + (p.status === "usulan" ? " (baru)" : "")]),
  );

  for (const r of rows) {
    if (r.kajianId) {
      const k = daftarKajian.get(r.kajianId);
      if (!k) continue;
      const nilai = r.nilaiBaru as NilaiBaruKajian;
      const dasar = {
        target: { jenis: "kajian" as const, id: k.kajian.id },
        namaTarget: k.kajian.judul,
        tempat: { id: k.tempat.id, nama: k.tempat.nama },
      };
      if (nilai.berhenti) {
        hasil.set(r.id, { ...dasar, berhenti: true, rincian: [] });
        continue;
      }
      const rincian: RincianUsulanEdit[] = [];
      if (nilai.judul !== undefined) {
        rincian.push({ label: "Judul", lama: k.kajian.judul, baru: nilai.judul });
      }
      if (nilai.pola || nilai.waktu) {
        rincian.push({
          label: "Jadwal",
          lama: teksJadwal(k.kajian.pola, k.kajian.waktu, k.tempat.zona),
          baru: teksJadwal(
            nilai.pola ?? k.kajian.pola,
            nilai.waktu ?? k.kajian.waktu,
            k.tempat.zona,
          ),
        });
      }
      if (nilai.pemateri) {
        const lama = pemateriSekarang.get(k.kajian.id) ?? [];
        const baru = nilai.pemateri.map((id) => namaPemateriUsulan.get(id) ?? "?");
        rincian.push({
          label: "Pemateri",
          lama: lama.length ? lama.join(", ") : null,
          baru: baru.length ? baru.join(", ") : null,
        });
      }
      if (nilai.tema !== undefined) {
        rincian.push({ label: "Tema", lama: k.kajian.tema, baru: nilai.tema });
      }
      if (nilai.audiens) {
        rincian.push({
          label: "Audiens",
          lama: NAMA_AUDIENS[k.kajian.audiens],
          baru: NAMA_AUDIENS[nilai.audiens],
        });
      }
      hasil.set(r.id, { ...dasar, berhenti: false, rincian });
      continue;
    }

    const t = r.tempatId ? daftarTempat.get(r.tempatId) : undefined;
    if (!t) continue;
    const nilai = r.nilaiBaru as NilaiBaruTempat;
    const rincian: RincianUsulanEdit[] = [];
    if (nilai.nama !== undefined) rincian.push({ label: "Nama", lama: t.nama, baru: nilai.nama });
    if (nilai.jenis) {
      rincian.push({
        label: "Jenis",
        lama: NAMA_JENIS_TEMPAT[t.jenis],
        baru: NAMA_JENIS_TEMPAT[nilai.jenis],
      });
    }
    if (nilai.lokasi) {
      const lama = { lng: t.lokasi.x, lat: t.lokasi.y };
      rincian.push({
        label: "Posisi",
        lama: koordinat(lama),
        baru: `${koordinat(nilai.lokasi)} (±${Math.round(jarakMeter(lama, nilai.lokasi))} m)`,
      });
    }
    if (nilai.alamat !== undefined) {
      rincian.push({ label: "Patokan", lama: t.alamat, baru: nilai.alamat });
    }
    if (nilai.fasilitas) {
      rincian.push({
        label: "Fasilitas",
        lama: daftarFasilitas(t.fasilitas),
        baru: daftarFasilitas(nilai.fasilitas),
      });
    }
    hasil.set(r.id, {
      target: { jenis: "tempat", id: t.id },
      namaTarget: t.nama,
      tempat: { id: t.id, nama: t.nama },
      berhenti: false,
      rincian,
    });
  }
  return hasil;
}

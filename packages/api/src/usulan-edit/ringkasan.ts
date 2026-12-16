import {
  lectures,
  lectureSpeakers,
  speakers,
  places,
  editProposals,
  type Db,
  type LectureChanges,
  type PlaceChanges,
  type Tx,
} from "@workspace/db";
import { AUDIENCE_LABEL, FACILITY_LABEL, PLACE_KIND_LABEL } from "@workspace/db/label";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { namaPemateri, teksJadwal } from "../bagikan/teks.ts";
import { latLng } from "../tampil.ts";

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

type BarisUsulanEdit = typeof editProposals.$inferSelect;

const koordinat = (l: { lat: number; lng: number }) => `${l.lat.toFixed(6)}, ${l.lng.toFixed(6)}`;

/** Jarak kasar dalam meter antara dua titik (cukup untuk "dipindah ±120 m"). */
function jarakMeter(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

const daftarFasilitas = (f: (keyof typeof FACILITY_LABEL)[]) =>
  f.length
    ? f
        .map((x) => FACILITY_LABEL[x])
        .toSorted((a, b) => a.localeCompare(b, "id"))
        .join(", ")
    : null;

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

  const idKajian = [...new Set(rows.flatMap((r) => (r.lectureId ? [r.lectureId] : [])))];
  const idTempat = [...new Set(rows.flatMap((r) => (r.placeId ? [r.placeId] : [])))];

  const daftarKajian = new Map(
    (idKajian.length
      ? await db
          .select({
            kajian: lectures,
            tempat: { id: places.id, nama: places.name, zona: places.timeZone },
          })
          .from(lectures)
          .innerJoin(places, eq(lectures.placeId, places.id))
          .where(inArray(lectures.id, idKajian))
      : []
    ).map((r) => [r.kajian.id, r]),
  );
  const daftarTempat = new Map(
    (idTempat.length ? await db.select().from(places).where(inArray(places.id, idTempat)) : []).map(
      (t) => [t.id, t],
    ),
  );

  // Pemateri tetap saat ini dan Pemateri yang diusulkan.
  const pemateriSekarang = new Map<string, string[]>();
  if (idKajian.length) {
    for (const r of await db
      .select({ kajianId: lectureSpeakers.lectureId, pemateri: speakers })
      .from(lectureSpeakers)
      .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
      .where(inArray(lectureSpeakers.lectureId, idKajian))
      .orderBy(asc(lectureSpeakers.position))) {
      const list = pemateriSekarang.get(r.kajianId) ?? [];
      list.push(namaPemateri(r.pemateri));
      pemateriSekarang.set(r.kajianId, list);
    }
  }
  const idPemateri = [
    ...new Set(
      rows.flatMap((r) => (r.lectureId && "speakerIds" in r.changes && r.changes.speakerIds) || []),
    ),
  ];
  const namaPemateriUsulan = new Map(
    (idPemateri.length
      ? await db.select().from(speakers).where(inArray(speakers.id, idPemateri))
      : []
    ).map((p) => [p.id, namaPemateri(p) + (p.status === "proposed" ? " (baru)" : "")]),
  );

  for (const r of rows) {
    if (r.lectureId) {
      const k = daftarKajian.get(r.lectureId);
      if (!k) continue;
      const nilai = r.changes as LectureChanges;
      const dasar = {
        target: { jenis: "kajian" as const, id: k.kajian.id },
        namaTarget: k.kajian.title,
        tempat: { id: k.tempat.id, nama: k.tempat.nama },
      };
      if (nilai.discontinue) {
        hasil.set(r.id, { ...dasar, berhenti: true, rincian: [] });
        continue;
      }
      const rincian: RincianUsulanEdit[] = [];
      if (nilai.title !== undefined) {
        rincian.push({ label: "Judul", lama: k.kajian.title, baru: nilai.title });
      }
      if (nilai.pattern || nilai.timing) {
        rincian.push({
          label: "Jadwal",
          lama: teksJadwal(k.kajian.pattern, k.kajian.timing, k.tempat.zona),
          baru: teksJadwal(
            nilai.pattern ?? k.kajian.pattern,
            nilai.timing ?? k.kajian.timing,
            k.tempat.zona,
          ),
        });
      }
      if (nilai.speakerIds) {
        const lama = pemateriSekarang.get(k.kajian.id) ?? [];
        const baru = nilai.speakerIds.map((id) => namaPemateriUsulan.get(id) ?? "?");
        rincian.push({
          label: "Pemateri",
          lama: lama.length ? lama.join(", ") : null,
          baru: baru.length ? baru.join(", ") : null,
        });
      }
      if (nilai.topic !== undefined) {
        rincian.push({ label: "Tema", lama: k.kajian.topic, baru: nilai.topic });
      }
      if (nilai.audience) {
        rincian.push({
          label: "Audiens",
          lama: AUDIENCE_LABEL[k.kajian.audience],
          baru: AUDIENCE_LABEL[nilai.audience],
        });
      }
      hasil.set(r.id, { ...dasar, berhenti: false, rincian });
      continue;
    }

    const t = r.placeId ? daftarTempat.get(r.placeId) : undefined;
    if (!t) continue;
    const nilai = r.changes as PlaceChanges;
    const rincian: RincianUsulanEdit[] = [];
    if (nilai.name !== undefined) rincian.push({ label: "Nama", lama: t.name, baru: nilai.name });
    if (nilai.kind) {
      rincian.push({
        label: "Jenis",
        lama: PLACE_KIND_LABEL[t.kind],
        baru: PLACE_KIND_LABEL[nilai.kind],
      });
    }
    if (nilai.location) {
      const lama = latLng(t.location);
      rincian.push({
        label: "Posisi",
        lama: koordinat(lama),
        baru: `${koordinat(nilai.location)} (±${Math.round(jarakMeter(lama, nilai.location))} m)`,
      });
    }
    if (nilai.address !== undefined) {
      rincian.push({ label: "Patokan", lama: t.address, baru: nilai.address });
    }
    if (nilai.facilities) {
      rincian.push({
        label: "Fasilitas",
        lama: daftarFasilitas(t.facilities),
        baru: daftarFasilitas(nilai.facilities),
      });
    }
    hasil.set(r.id, {
      target: { jenis: "tempat", id: t.id },
      namaTarget: t.name,
      tempat: { id: t.id, nama: t.name },
      berhenti: false,
      rincian,
    });
  }
  return hasil;
}

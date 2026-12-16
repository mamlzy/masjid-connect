import { lectures, lectureSpeakers, speakers, exceptions, places, type Db } from "@workspace/db";
import {
  hitungSesi,
  sesiKeJson,
  type PerubahanTercatat,
  type Tanggal,
  type TempatJadwal,
} from "@workspace/jadwal";
import { and, asc, between, eq, inArray, sql, type SQL } from "drizzle-orm";

import { KAJIAN_TAMPIL, PEMATERI_TAMPIL, PERUBAHAN_TAMPIL, statusTampil } from "../tampil.ts";
import type { KajianDenganSesi, PemateriRingkas } from "./schema.ts";

/**
 * Untuk query atas tabel `tempat`: Tempat itu punya Kajian aktif, yaitu Kajian tampil
 * yang Rutin, atau Sekali yang tanggalnya belum lewat (hari ini lokal Tempat).
 * `hanyaTerverifikasi`: hanya Kajian Terverifikasi yang dihitung.
 */
export function adaKajianAktif(
  sekarang: Date,
  { hanyaTerverifikasi = false }: { hanyaTerverifikasi?: boolean } = {},
): SQL<boolean> {
  const hariIniTempat = sql`(${sekarang.toISOString()}::timestamptz AT TIME ZONE CASE ${places.timeZone}
    WHEN 'WIB' THEN 'Asia/Jakarta' WHEN 'WITA' THEN 'Asia/Makassar' ELSE 'Asia/Jayapura' END)::date`;
  return sql<boolean>`EXISTS (
    SELECT 1 FROM ${lectures}
    WHERE ${lectures.placeId} = ${places.id}
      AND ${KAJIAN_TAMPIL}
      AND ${hanyaTerverifikasi ? sql`${lectures.status} = 'verified'` : sql`true`}
      AND (${lectures.kind} = 'recurring' OR (${lectures.pattern}->>'date')::date >= ${hariIniTempat})
  )`;
}

/**
 * Melengkapi baris Kajian dengan Pemateri dan Sesi dalam `rentang` (tanggal lokal
 * Tempat, inklusif). Kajian yang tidak tampil (Ditolak, Berhenti) atau tanpa Sesi di
 * rentang itu tidak dikembalikan. Hasil urut menurut Sesi pertama.
 */
export async function kajianDenganSesi(
  db: Db,
  semua: { kajian: typeof lectures.$inferSelect; tempat: TempatJadwal }[],
  rentang: { dari: Tanggal; sampai: Tanggal },
): Promise<KajianDenganSesi[]> {
  return (await muatKajian(db, semua, rentang))
    .map(({ kajian: k, tempat: lokasi, perubahan: p }) => ({
      ...k,
      sesi: hitungSesi({ kajian: k, perubahan: p, tempat: lokasi, rentang }).map(sesiKeJson),
    }))
    .filter((k) => k.sesi.length > 0)
    .toSorted((a, b) => a.sesi[0]!.mulai.localeCompare(b.sesi[0]!.mulai));
}

export type KajianTanpaSesi = Omit<KajianDenganSesi, "sesi">;

/**
 * Kajian yang tampil (urutan masukan) dengan Pemateri tetapnya dan Perubahan non-Ditolak
 * di `rentang` (urut waktu dibuat), tanpa menghitung Sesi. `tempat` dikembalikan apa adanya.
 */
export async function muatKajian<T>(
  db: Db,
  semua: { kajian: typeof lectures.$inferSelect; tempat: T }[],
  rentang: { dari: Tanggal; sampai: Tanggal },
): Promise<{ kajian: KajianTanpaSesi; tempat: T; perubahan: PerubahanSesi[] }[]> {
  const daftar = semua.flatMap(({ kajian: k, tempat: lokasi }) =>
    k.status === "proposed" || k.status === "verified"
      ? [{ kajian: { ...k, status: k.status }, lokasi }]
      : [],
  );
  if (!daftar.length) return [];
  const ids = daftar.map((d) => d.kajian.id);

  const relasi = await db
    .select({ kajianId: lectureSpeakers.lectureId, pemateri: speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .where(and(inArray(lectureSpeakers.lectureId, ids), PEMATERI_TAMPIL))
    .orderBy(asc(lectureSpeakers.position));

  const pemateriKajian = new Map<string, PemateriRingkas[]>();
  for (const r of relasi) {
    const list = pemateriKajian.get(r.kajianId) ?? [];
    list.push(ringkasPemateri(r.pemateri));
    pemateriKajian.set(r.kajianId, list);
  }

  // Perubahan Ditolak (atau Usulan akun Ditahan) tidak berlaku. Urut waktu dibuat: yang terakhir menang (lihat hitungSesi).
  const barisPerubahan = await db
    .select()
    .from(exceptions)
    .where(
      and(
        inArray(exceptions.lectureId, ids),
        between(exceptions.occurrenceDate, rentang.dari, rentang.sampai),
        PERUBAHAN_TAMPIL,
      ),
    )
    .orderBy(asc(exceptions.createdAt), asc(exceptions.id));

  // Pemateri pengganti yang belum termuat lewat relasi Kajian.
  const dikenal = new Map(relasi.map((r) => [r.pemateri.id, ringkasPemateri(r.pemateri)]));
  const belum = [...new Set(barisPerubahan.flatMap((p) => p.speakerIds ?? []))].filter(
    (id) => !dikenal.has(id),
  );
  if (belum.length) {
    for (const p of await db
      .select()
      .from(speakers)
      .where(and(inArray(speakers.id, belum), PEMATERI_TAMPIL))) {
      dikenal.set(p.id, ringkasPemateri(p));
    }
  }

  const perubahanKajian = new Map<string, PerubahanSesi[]>();
  for (const p of barisPerubahan) {
    const list = perubahanKajian.get(p.lectureId) ?? [];
    list.push(kePerubahanSesi(p, dikenal));
    perubahanKajian.set(p.lectureId, list);
  }

  return daftar.map(({ kajian: k, lokasi }) => ({
    kajian: {
      id: k.id,
      jenis: k.kind,
      judul: k.title,
      tema: k.topic,
      audiens: k.audience,
      linkLive: k.livestreamUrl,
      catatan: k.notes,
      status: k.status,
      pola: k.pattern,
      waktu: k.timing,
      pemateri: pemateriKajian.get(k.id) ?? [],
    },
    tempat: lokasi,
    perubahan: perubahanKajian.get(k.id) ?? [],
  }));
}

export function ringkasPemateri(p: typeof speakers.$inferSelect): PemateriRingkas {
  // Pemateri Ditolak tidak pernah dimuat untuk publik (PEMATERI_TAMPIL).
  const status = statusTampil(p.status);
  return { id: p.id, nama: p.name, gelar: p.honorific, gender: p.gender, status };
}

export type PerubahanSesi = PerubahanTercatat<PemateriRingkas>;

function kePerubahanSesi(
  p: typeof exceptions.$inferSelect,
  dikenal: Map<string, PemateriRingkas>,
): PerubahanSesi {
  const info = {
    id: p.id,
    tanggal: p.occurrenceDate,
    status: statusTampil(p.status),
  } as const;
  switch (p.kind) {
    case "cancelled":
      return { ...info, kind: "cancelled" };
    case "speaker_changed":
      return {
        ...info,
        kind: "speaker_changed",
        pemateri: (p.speakerIds ?? []).flatMap((id) => dikenal.get(id) ?? []),
      };
    case "time_changed":
      return { ...info, kind: "time_changed", jam: p.time! };
  }
}

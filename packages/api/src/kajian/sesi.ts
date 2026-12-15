import { kajian, kajianPemateri, pemateri, perubahan, tempat, type Db } from "@workspace/db";
import {
  hitungSesi,
  sesiKeJson,
  type PerubahanTercatat,
  type Tanggal,
  type TempatJadwal,
} from "@workspace/jadwal";
import { and, asc, between, eq, inArray, ne, sql, type SQL } from "drizzle-orm";

import { bukanUsulanDitahan, KAJIAN_TAMPIL, PEMATERI_TAMPIL } from "../tampil.ts";
import type { KajianDenganSesi, PemateriRingkas } from "./schema.ts";

// Dipindah ke tampil.ts; diekspor ulang untuk kode yang sudah mengimpornya dari sini.
export { KAJIAN_TAMPIL };

/**
 * Untuk query atas tabel `tempat`: Tempat itu punya Kajian aktif, yaitu Kajian tampil
 * yang Rutin, atau Sekali yang tanggalnya belum lewat (hari ini lokal Tempat).
 * `hanyaTerverifikasi`: hanya Kajian Terverifikasi yang dihitung.
 */
export function adaKajianAktif(
  sekarang: Date,
  { hanyaTerverifikasi = false }: { hanyaTerverifikasi?: boolean } = {},
): SQL<boolean> {
  const hariIniTempat = sql`(${sekarang.toISOString()}::timestamptz AT TIME ZONE CASE ${tempat.zonaWaktu}
    WHEN 'WIB' THEN 'Asia/Jakarta' WHEN 'WITA' THEN 'Asia/Makassar' ELSE 'Asia/Jayapura' END)::date`;
  return sql<boolean>`EXISTS (
    SELECT 1 FROM ${kajian}
    WHERE ${kajian.tempatId} = ${tempat.id}
      AND ${KAJIAN_TAMPIL}
      AND ${hanyaTerverifikasi ? sql`${kajian.status} = 'terverifikasi'` : sql`true`}
      AND (${kajian.jenis} = 'rutin' OR (${kajian.pola}->>'tanggal')::date >= ${hariIniTempat})
  )`;
}

/**
 * Melengkapi baris Kajian dengan Pemateri dan Sesi dalam `rentang` (tanggal lokal
 * Tempat, inklusif). Kajian yang tidak tampil (Ditolak, Berhenti) atau tanpa Sesi di
 * rentang itu tidak dikembalikan. Hasil urut menurut Sesi pertama.
 */
export async function kajianDenganSesi(
  db: Db,
  semua: { kajian: typeof kajian.$inferSelect; tempat: TempatJadwal }[],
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
  semua: { kajian: typeof kajian.$inferSelect; tempat: T }[],
  rentang: { dari: Tanggal; sampai: Tanggal },
): Promise<{ kajian: KajianTanpaSesi; tempat: T; perubahan: PerubahanSesi[] }[]> {
  const daftar = semua.flatMap(({ kajian: k, tempat: lokasi }) =>
    k.status === "usulan" || k.status === "terverifikasi"
      ? [{ kajian: { ...k, status: k.status }, lokasi }]
      : [],
  );
  if (!daftar.length) return [];
  const ids = daftar.map((d) => d.kajian.id);

  const relasi = await db
    .select({ kajianId: kajianPemateri.kajianId, pemateri })
    .from(kajianPemateri)
    .innerJoin(pemateri, eq(kajianPemateri.pemateriId, pemateri.id))
    .where(and(inArray(kajianPemateri.kajianId, ids), PEMATERI_TAMPIL))
    .orderBy(asc(kajianPemateri.urutan));

  const pemateriKajian = new Map<string, PemateriRingkas[]>();
  for (const r of relasi) {
    const list = pemateriKajian.get(r.kajianId) ?? [];
    list.push(ringkasPemateri(r.pemateri));
    pemateriKajian.set(r.kajianId, list);
  }

  // Perubahan Ditolak (atau Usulan akun Ditahan) tidak berlaku. Urut waktu dibuat: yang terakhir menang (lihat hitungSesi).
  const barisPerubahan = await db
    .select()
    .from(perubahan)
    .where(
      and(
        inArray(perubahan.kajianId, ids),
        between(perubahan.tanggal, rentang.dari, rentang.sampai),
        ne(perubahan.status, "ditolak"),
        bukanUsulanDitahan(perubahan),
      ),
    )
    .orderBy(asc(perubahan.dibuatPada), asc(perubahan.id));

  // Pemateri pengganti yang belum termuat lewat relasi Kajian.
  const dikenal = new Map(relasi.map((r) => [r.pemateri.id, ringkasPemateri(r.pemateri)]));
  const belum = [...new Set(barisPerubahan.flatMap((p) => p.pemateri ?? []))].filter(
    (id) => !dikenal.has(id),
  );
  if (belum.length) {
    for (const p of await db
      .select()
      .from(pemateri)
      .where(and(inArray(pemateri.id, belum), PEMATERI_TAMPIL))) {
      dikenal.set(p.id, ringkasPemateri(p));
    }
  }

  const perubahanKajian = new Map<string, PerubahanSesi[]>();
  for (const p of barisPerubahan) {
    const list = perubahanKajian.get(p.kajianId) ?? [];
    list.push(kePerubahanSesi(p, dikenal));
    perubahanKajian.set(p.kajianId, list);
  }

  return daftar.map(({ kajian: k, lokasi }) => ({
    kajian: {
      id: k.id,
      jenis: k.jenis,
      judul: k.judul,
      tema: k.tema,
      audiens: k.audiens,
      linkLive: k.linkLive,
      catatan: k.catatan,
      status: k.status,
      pola: k.pola,
      waktu: k.waktu,
      pemateri: pemateriKajian.get(k.id) ?? [],
    },
    tempat: lokasi,
    perubahan: perubahanKajian.get(k.id) ?? [],
  }));
}

export function ringkasPemateri(p: typeof pemateri.$inferSelect): PemateriRingkas {
  // Pemateri Ditolak tidak pernah dimuat untuk publik (PEMATERI_TAMPIL).
  const status = p.status === "terverifikasi" ? "terverifikasi" : "usulan";
  return { id: p.id, nama: p.nama, gelar: p.gelar, gender: p.gender, status };
}

export type PerubahanSesi = PerubahanTercatat<PemateriRingkas>;

function kePerubahanSesi(
  p: typeof perubahan.$inferSelect,
  dikenal: Map<string, PemateriRingkas>,
): PerubahanSesi {
  const info = {
    id: p.id,
    tanggal: p.tanggal,
    status: p.status === "terverifikasi" ? "terverifikasi" : "usulan",
  } as const;
  switch (p.jenis) {
    case "libur":
      return { ...info, jenis: "libur" };
    case "ganti_pemateri":
      return {
        ...info,
        jenis: "ganti_pemateri",
        pemateri: (p.pemateri ?? []).flatMap((id) => dikenal.get(id) ?? []),
      };
    case "ganti_jam":
      return { ...info, jenis: "ganti_jam", jam: p.jam! };
  }
}

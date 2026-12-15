import { kajian, kajianPemateri, pemateri, perubahan, tempat, type Db } from "@workspace/db";
import { hitungSesi, type Perubahan, type Tanggal, type TempatJadwal } from "@workspace/jadwal";
import { and, asc, between, eq, inArray, ne, sql, type SQL } from "drizzle-orm";

import { bukanUsulanDitahan, KAJIAN_TAMPIL } from "../tampil.ts";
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
    .where(inArray(kajianPemateri.kajianId, ids))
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
    for (const p of await db.select().from(pemateri).where(inArray(pemateri.id, belum))) {
      dikenal.set(p.id, ringkasPemateri(p));
    }
  }

  const perubahanKajian = new Map<string, PerubahanSesi[]>();
  for (const p of barisPerubahan) {
    const list = perubahanKajian.get(p.kajianId) ?? [];
    list.push(kePerubahanSesi(p, dikenal));
    perubahanKajian.set(p.kajianId, list);
  }

  return daftar
    .map(({ kajian: k, lokasi }) => {
      const pem = pemateriKajian.get(k.id) ?? [];
      const sesi = hitungSesi({
        kajian: { pola: k.pola, waktu: k.waktu, pemateri: pem },
        perubahan: perubahanKajian.get(k.id) ?? [],
        tempat: lokasi,
        rentang,
      });
      return {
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
        pemateri: pem,
        sesi: sesi.map((s) => ({
          tanggal: s.tanggal,
          hari: s.hari,
          jamMulai: s.jamMulai,
          mulai: s.mulai.toISOString(),
          perkiraan: s.perkiraan,
          libur: s.libur,
          berubah: s.berubah,
          pemateri: s.pemateri,
          pemateriSemula: s.pemateriSemula ?? null,
          perubahan: s.perubahan.map(({ id, jenis, status }) => ({ id, jenis, status })),
        })),
      };
    })
    .filter((k) => k.sesi.length > 0)
    .toSorted((a, b) => a.sesi[0]!.mulai.localeCompare(b.sesi[0]!.mulai));
}

export function ringkasPemateri(p: typeof pemateri.$inferSelect): PemateriRingkas {
  return { id: p.id, nama: p.nama, gelar: p.gelar, gender: p.gender, status: p.status };
}

type InfoPerubahan = { id: string; status: "usulan" | "terverifikasi" };
type PerubahanSesi = Perubahan<PemateriRingkas> & InfoPerubahan;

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

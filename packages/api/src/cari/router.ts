import { kajian, kajianPemateri, pemateri, tempat, type Db } from "@workspace/db";
import { and, asc, eq, inArray, isNull, ne, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { bukanUsulanDitahan } from "../ditahan.ts";
import { PemateriRingkasSchema } from "../kajian/schema.ts";
import { KAJIAN_TAMPIL, ringkasPemateri } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";

const LokasiSchema = z.object({
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
});

const HasilPemateriSchema = PemateriRingkasSchema.extend({
  alias: z.array(z.string()),
  /** Jarak ke Tempat terdekat tempat ia mengisi; null tanpa lokasi pencari atau tanpa Kajian. */
  jarakMeter: z.number().nullable(),
});

const HasilTempatSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["masjid", "musholla", "gedung", "ruang_terbuka"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  lokasi: LokasiSchema,
  status: z.enum(["usulan", "terverifikasi"]),
  /** Jarak dari lokasi pencari, null bila lokasinya tidak dikirim. */
  jarakMeter: z.number().nullable(),
});

const HasilKajianSchema = z.object({
  id: z.uuid(),
  judul: z.string(),
  tema: z.string().nullable(),
  status: z.enum(["usulan", "terverifikasi"]),
  tempat: z.object({ id: z.uuid(), nama: z.string() }),
  pemateri: z.array(PemateriRingkasSchema),
  jarakMeter: z.number().nullable(),
});

/** Batas kecocokan trigram (0..1). Salah ketik ringan seperti "istiklal" skornya 0.5. */
const AMBANG = 0.4;
/** Hasil per kelompok. */
const BATAS = 8;

/** Penalti jarak: tiap 50 km mengurangi skor 1, paling banyak 0.3 (lihat `urutan`). */
const METER_PER_SKOR = 50_000;
const PENALTI_JARAK_MAKS = 0.3;

type Lokasi = z.infer<typeof LokasiSchema>;
/** Db atau transaksinya; pencarian berjalan dalam satu transaksi (lihat `gabungan`). */
type Kueri = Pick<Db, "select">;

/** Jarak (meter) dari kolom geometri Tempat ke lokasi pencari. */
function jarakDari(kolom: SQL | typeof tempat.lokasi, lokasi: Lokasi) {
  return sql`ST_Distance((${kolom})::geography, ST_SetSRID(ST_MakePoint(${lokasi.lng}, ${lokasi.lat}), 4326)::geography)`;
}

/**
 * Urutan hasil: kecocokan teks dikurangi penalti jarak, sehingga hasil yang sama
 * cocoknya didahulukan yang dekat, tapi yang jauh dan jauh lebih cocok tetap di atas.
 */
function urutan(skor: SQL<number>, jarak: SQL | null) {
  if (!jarak) return [sql`${skor} DESC`];
  return [
    sql`${skor} - least(coalesce(${jarak}, 'Infinity') / ${METER_PER_SKOR}, ${PENALTI_JARAK_MAKS}) DESC`,
    sql`${jarak} ASC NULLS LAST`,
  ];
}

/** Tempat yang boleh tampil ke publik. */
const TEMPAT_TAMPIL = and(ne(tempat.status, "ditolak"), bukanUsulanDitahan(tempat));
/** Kajian yang boleh tampil ke publik (Tempat-nya juga harus tampil). */
const KAJIAN_DAN_TEMPAT_TAMPIL = and(KAJIAN_TAMPIL, bukanUsulanDitahan(kajian), TEMPAT_TAMPIL);

const angkaAtauNull = (x: unknown) => (x == null ? null : Number(x));

/** Gelar yang sering ikut diketik tapi bukan bagian nama ("ustadz adi hidayat"). */
const GELAR =
  /^(ustadzah|ustadz|ustazah|ustaz|ustad|ust|ustdzh|syaikh|syekh|syeikh|kh|dr|prof|lc)\.?$/i;

/** Kueri tanpa kata gelar, kecuali bila kuerinya hanya gelar. */
function tanpaGelar(q: string): string {
  const kata = q.split(/\s+/).filter((k) => !GELAR.test(k));
  return kata.length ? kata.join(" ") : q;
}

/**
 * Kecocokan trigram terbaik `q` dengan nama atau salah satu alias Pemateri.
 * Teks pendek (singkatan seperti "UAH") dibandingkan utuh, karena word_similarity
 * menganggap "UAH" dan "UAS" cukup mirip.
 */
function skorPemateri(q: string) {
  return sql<number>`(
    SELECT max(CASE WHEN length(x) <= 4 THEN similarity(${q}, x) ELSE word_similarity(${q}, x) END)
    FROM unnest(ARRAY[${pemateri.nama}] || ${pemateri.alias}) AS x
  )`;
}

async function cariPemateri(db: Kueri, q: string, lokasi: Lokasi | undefined) {
  const skor = skorPemateri(tanpaGelar(q));
  // Jarak Pemateri = Tempat terdekat tempat ia mengisi Kajian yang tampil.
  const jarak = lokasi
    ? sql`(
        SELECT min(${jarakDari(tempat.lokasi, lokasi)})
        FROM ${kajianPemateri}
        JOIN ${kajian} ON ${kajian.id} = ${kajianPemateri.kajianId}
        JOIN ${tempat} ON ${tempat.id} = ${kajian.tempatId}
        WHERE ${kajianPemateri.pemateriId} = ${pemateri.id} AND ${KAJIAN_DAN_TEMPAT_TAMPIL}
      )`
    : null;
  const rows = await db
    .select({ pemateri, jarak: jarak ?? sql`NULL` })
    .from(pemateri)
    .where(
      and(isNull(pemateri.digabungKe), bukanUsulanDitahan(pemateri), sql`${skor} >= ${AMBANG}`),
    )
    .orderBy(...urutan(skor, jarak), asc(pemateri.id))
    .limit(BATAS);
  return rows.map((r) => ({
    ...ringkasPemateri(r.pemateri),
    alias: r.pemateri.alias,
    jarakMeter: angkaAtauNull(r.jarak),
  }));
}

async function cariTempat(db: Kueri, q: string, lokasi: Lokasi | undefined) {
  const skor = sql<number>`word_similarity(${q}, ${tempat.nama})`;
  const jarak = lokasi ? jarakDari(tempat.lokasi, lokasi) : null;
  const rows = await db
    .select({ tempat, jarak: jarak ?? sql`NULL` })
    .from(tempat)
    // `<%` memakai indeks trigram nama (ribuan Tempat hasil impor OSM); ambangnya
    // di-set per transaksi oleh `gabungan`.
    .where(and(TEMPAT_TAMPIL, sql`${q} <% ${tempat.nama}`))
    .orderBy(...urutan(skor, jarak), asc(tempat.id))
    .limit(BATAS);
  return rows.map(({ tempat: t, jarak: j }) => ({
    id: t.id,
    jenis: t.jenis,
    nama: t.nama,
    alamat: t.alamat,
    lokasi: { lng: t.lokasi.x, lat: t.lokasi.y },
    status: t.status === "terverifikasi" ? ("terverifikasi" as const) : ("usulan" as const),
    jarakMeter: angkaAtauNull(j),
  }));
}

async function cariKajian(db: Kueri, q: string, lokasi: Lokasi | undefined) {
  const skor = sql<number>`greatest(word_similarity(${q}, ${kajian.judul}), word_similarity(${q}, coalesce(${kajian.tema}, '')))`;
  const jarak = lokasi ? jarakDari(tempat.lokasi, lokasi) : null;
  const rows = await db
    .select({ kajian, tempat: { id: tempat.id, nama: tempat.nama }, jarak: jarak ?? sql`NULL` })
    .from(kajian)
    .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
    .where(and(KAJIAN_DAN_TEMPAT_TAMPIL, sql`${skor} >= ${AMBANG}`))
    .orderBy(...urutan(skor, jarak), asc(kajian.id))
    .limit(BATAS);
  if (!rows.length) return [];

  const relasi = await db
    .select({ kajianId: kajianPemateri.kajianId, pemateri })
    .from(kajianPemateri)
    .innerJoin(pemateri, eq(kajianPemateri.pemateriId, pemateri.id))
    .where(
      inArray(
        kajianPemateri.kajianId,
        rows.map((r) => r.kajian.id),
      ),
    )
    .orderBy(asc(kajianPemateri.urutan));

  return rows.map(({ kajian: k, tempat: t, jarak: j }) => ({
    id: k.id,
    judul: k.judul,
    tema: k.tema,
    status: k.status === "terverifikasi" ? ("terverifikasi" as const) : ("usulan" as const),
    tempat: t,
    pemateri: relasi.filter((r) => r.kajianId === k.id).map((r) => ringkasPemateri(r.pemateri)),
    jarakMeter: angkaAtauNull(j),
  }));
}

const gabungan = publik
  .input(
    z.object({
      q: z.string().trim().min(1).max(100),
      /** Lokasi pencari (GPS atau pusat kota pilihan); hasil di dekatnya didahulukan. */
      lokasi: LokasiSchema.optional(),
    }),
  )
  .output(
    z.object({
      pemateri: z.array(HasilPemateriSchema),
      tempat: z.array(HasilTempatSchema),
      kajian: z.array(HasilKajianSchema),
    }),
  )
  .handler(({ input: { q, lokasi }, context }) =>
    context.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(AMBANG)}, true)`,
      );
      return {
        pemateri: await cariPemateri(tx, q, lokasi),
        tempat: await cariTempat(tx, q, lokasi),
        kajian: await cariKajian(tx, q, lokasi),
      };
    }),
  );

export const cariRouter = { gabungan };

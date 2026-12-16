import { lectures, lectureSpeakers, speakers, places, type Db } from "@workspace/db";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { PemateriRingkasSchema, StatusTampilSchema } from "../kajian/schema.ts";
import { ringkasPemateri } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";
import {
  KAJIAN_DAN_TEMPAT_TAMPIL,
  PEMATERI_TAMPIL,
  TEMPAT_TAMPIL,
  statusTampil,
  latLng,
} from "../tampil.ts";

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
  jenis: z.enum(["mosque", "musalla", "building", "open_space"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  lokasi: LokasiSchema,
  status: StatusTampilSchema,
  /** Jarak dari lokasi pencari, null bila lokasinya tidak dikirim. */
  jarakMeter: z.number().nullable(),
});

const HasilKajianSchema = z.object({
  id: z.uuid(),
  judul: z.string(),
  tema: z.string().nullable(),
  status: StatusTampilSchema,
  tempat: z.object({ id: z.uuid(), nama: z.string() }),
  pemateri: z.array(PemateriRingkasSchema),
  jarakMeter: z.number().nullable(),
});

/** Batas kecocokan trigram (0..1). Salah ketik ringan seperti "istiklal" skornya 0.5. */
export const AMBANG = 0.4;
/** Hasil per kelompok. */
const BATAS = 8;
/** Hasil `cari.tempat` (kotak pencarian peta). */
const BATAS_KOTAK_PETA = 3;

/** Penalti jarak: tiap 50 km mengurangi skor 1, paling banyak 0.3 (lihat `urutan`). */
const METER_PER_SKOR = 50_000;
const PENALTI_JARAK_MAKS = 0.3;

type Lokasi = z.infer<typeof LokasiSchema>;
/** Db atau transaksinya; pencarian berjalan dalam satu transaksi (lihat `gabungan`). */
type Kueri = Pick<Db, "select">;

/** Jarak (meter) dari kolom geometri Tempat ke lokasi pencari. */
function jarakDari(kolom: SQL | typeof places.location, lokasi: Lokasi) {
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

const angkaAtauNull = (x: unknown) => (x == null ? null : Number(x));

/** Gelar yang sering ikut diketik tapi bukan bagian nama ("ustadz adi hidayat"). */
const GELAR =
  /^(ustadzah|ustadz|ustazah|ustaz|ustad|ust|ustdzh|syaikh|syekh|syeikh|kh|dr|prof|lc)\.?$/i;

/** Kueri tanpa kata gelar, kecuali bila kuerinya hanya gelar. */
export function tanpaGelar(q: string): string {
  const kata = q.split(/\s+/).filter((k) => !GELAR.test(k));
  return kata.length ? kata.join(" ") : q;
}

/**
 * Kecocokan trigram terbaik `q` dengan nama atau salah satu alias Pemateri.
 * Teks pendek (singkatan seperti "UAH") dibandingkan utuh, karena word_similarity
 * menganggap "UAH" dan "UAS" cukup mirip.
 */
export function skorPemateri(q: string) {
  return sql<number>`(
    SELECT max(CASE WHEN length(x) <= 4 THEN similarity(${q}, x) ELSE word_similarity(${q}, x) END)
    FROM unnest(ARRAY[${speakers.name}] || ${speakers.aliases}) AS x
  )`;
}

async function cariPemateri(db: Kueri, q: string, lokasi: Lokasi | undefined) {
  const skor = skorPemateri(tanpaGelar(q));
  // Jarak Pemateri = Tempat terdekat tempat ia mengisi Kajian yang tampil.
  const jarak = lokasi
    ? sql`(
        SELECT min(${jarakDari(places.location, lokasi)})
        FROM ${lectureSpeakers}
        JOIN ${lectures} ON ${lectures.id} = ${lectureSpeakers.lectureId}
        JOIN ${places} ON ${places.id} = ${lectures.placeId}
        WHERE ${lectureSpeakers.speakerId} = ${speakers.id} AND ${KAJIAN_DAN_TEMPAT_TAMPIL}
      )`
    : null;
  const rows = await db
    .select({ pemateri: speakers, jarak: jarak ?? sql`NULL` })
    .from(speakers)
    .where(and(PEMATERI_TAMPIL, sql`${skor} >= ${AMBANG}`))
    .orderBy(...urutan(skor, jarak), asc(speakers.id))
    .limit(BATAS);
  return rows.map((r) => ({
    ...ringkasPemateri(r.pemateri),
    alias: r.pemateri.aliases,
    jarakMeter: angkaAtauNull(r.jarak),
  }));
}

async function cariTempat(db: Kueri, q: string, lokasi: Lokasi | undefined, batas = BATAS) {
  const skor = sql<number>`word_similarity(${q}, ${places.name})`;
  const jarak = lokasi ? jarakDari(places.location, lokasi) : null;
  const rows = await db
    .select({ tempat: places, jarak: jarak ?? sql`NULL` })
    .from(places)
    // `<%` memakai indeks trigram nama (ribuan Tempat hasil impor OSM); ambangnya
    // di-set per transaksi oleh `gabungan`.
    .where(and(TEMPAT_TAMPIL, sql`${q} <% ${places.name}`))
    .orderBy(...urutan(skor, jarak), asc(places.id))
    .limit(batas);
  return rows.map(({ tempat: t, jarak: j }) => ({
    id: t.id,
    jenis: t.kind,
    nama: t.name,
    alamat: t.address,
    lokasi: latLng(t.location),
    status: statusTampil(t.status),
    jarakMeter: angkaAtauNull(j),
    osm: t.osmType && t.osmId != null ? { tipe: t.osmType, id: t.osmId } : null,
  }));
}

async function cariKajian(db: Kueri, q: string, lokasi: Lokasi | undefined) {
  const skor = sql<number>`greatest(word_similarity(${q}, ${lectures.title}), word_similarity(${q}, coalesce(${lectures.topic}, '')))`;
  const jarak = lokasi ? jarakDari(places.location, lokasi) : null;
  const rows = await db
    .select({
      kajian: lectures,
      tempat: { id: places.id, nama: places.name },
      jarak: jarak ?? sql`NULL`,
    })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(KAJIAN_DAN_TEMPAT_TAMPIL, sql`${skor} >= ${AMBANG}`))
    .orderBy(...urutan(skor, jarak), asc(lectures.id))
    .limit(BATAS);
  if (!rows.length) return [];

  const relasi = await db
    .select({ kajianId: lectureSpeakers.lectureId, pemateri: speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .where(
      and(
        inArray(
          lectureSpeakers.lectureId,
          rows.map((r) => r.kajian.id),
        ),
        PEMATERI_TAMPIL,
      ),
    )
    .orderBy(asc(lectureSpeakers.position));

  return rows.map(({ kajian: k, tempat: t, jarak: j }) => ({
    id: k.id,
    judul: k.title,
    tema: k.topic,
    status: statusTampil(k.status),
    tempat: t,
    pemateri: relasi.filter((r) => r.kajianId === k.id).map((r) => ringkasPemateri(r.pemateri)),
    jarakMeter: angkaAtauNull(j),
  }));
}

/** Jalankan `cari` dengan ambang trigram `AMBANG` (berlaku untuk `<%` dalam transaksi ini). */
function denganAmbang<T>(db: Db, cari: (tx: Kueri) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(AMBANG)}, true)`,
    );
    return cari(tx);
  });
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
    denganAmbang(context.db, async (tx) => ({
      pemateri: await cariPemateri(tx, q, lokasi),
      // `osm` hanya untuk `cari.tempat`; skema keluaran di atas membuangnya.
      tempat: await cariTempat(tx, q, lokasi),
      kajian: await cariKajian(tx, q, lokasi),
    })),
  );

const HasilTempatPetaSchema = HasilTempatSchema.extend({
  jarakMeter: z.number(),
  /** Objek OSM asal Tempat impor; null untuk Usulan jamaah dan data contoh. */
  osm: z.object({ tipe: z.enum(["node", "way", "relation"]), id: z.number() }).nullable(),
});

/**
 * Kotak pencarian di Peta dan Usulkan Tempat: hanya Tempat, paling banyak 3, yang
 * dekat tengah peta didahulukan.
 */
const tempatPeta = publik
  .input(
    z.object({
      q: z.string().trim().min(3).max(100),
      /** Tengah peta yang sedang dilihat (bukan GPS); jarak dihitung dari sini. */
      tengah: LokasiSchema,
    }),
  )
  .output(z.array(HasilTempatPetaSchema))
  .handler(async ({ input: { q, tengah }, context }) => {
    const hasil = await denganAmbang(context.db, (tx) =>
      cariTempat(tx, q, tengah, BATAS_KOTAK_PETA),
    );
    return hasil.map((t) => ({ ...t, jarakMeter: Math.round(t.jarakMeter ?? 0) }));
  });

export const cariRouter = { gabungan, tempat: tempatPeta };

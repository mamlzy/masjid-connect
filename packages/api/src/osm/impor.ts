import { type Db, imporOsm, type KolomDikoreksi, tempat } from "@workspace/db";
import { and, eq, isNotNull, lt, not, sql } from "drizzle-orm";

import { zonaWaktuDariKoordinat } from "./zona-waktu.ts";

/** Satu fitur OSM yang sudah diurai; area sudah diubah menjadi titik tengahnya. */
export interface FiturOsm {
  tipe: "node" | "way" | "relation";
  id: number;
  lokasi: { lng: number; lat: number };
  tags: Record<string, string>;
}

export interface OpsiImpor {
  /** Waktu impor, dari Clock. */
  waktu: Date;
  /** URL atau nama berkas ekstrak, untuk catatan impor. */
  sumber: string;
  /**
   * Sembunyikan Tempat OSM yang tidak ada di `fitur` (default: true). Matikan untuk
   * ekstrak sebagian (misal satu pulau), karena di luar ekstrak semuanya "hilang".
   */
  sembunyikanYangHilang?: boolean;
}

export interface HasilImpor {
  dibuat: number;
  diperbarui: number;
  disembunyikan: number;
  /** Fitur yang bukan masjid/musholla atau berada di luar WIB/WITA/WIT. */
  dilewati: number;
}

const UKURAN_BATCH = 1000;

/**
 * Kondisi SQL "Tempat ini punya Kajian", yang mencegah Tempat disembunyikan saat hilang
 * dari OSM. Tabel Kajian belum ada; tiket Usulkan Kajian (#8) menggantinya dengan
 * `exists (select 1 from kajian where kajian.tempat_id = tempat.id)` dan menambah
 * test-nya di test/impor-osm.test.ts.
 */
const punyaKajian = sql<boolean>`false`;

/** Mushola/Musholla/Musala (dan variasi ejaannya), Surau, Langgar → Musholla. */
const POLA_MUSHOLLA = /\b(mush?[ao]ll?ah?|surau|langgar)\b/i;

function tebakJenis(nama: string): "masjid" | "musholla" {
  return POLA_MUSHOLLA.test(nama) ? "musholla" : "masjid";
}

/** Saringan ADR 0002. Ekstrak sudah disaring osmium; ini menjaga inti tetap benar sendiri. */
function tempatIbadahMuslim(tags: FiturOsm["tags"]): boolean {
  return tags.amenity === "place_of_worship" && tags.religion === "muslim";
}

/** `addr:full`, atau "jalan No. nomor, kota" dari tag addr:* yang ada; null bila kosong. */
function alamatDariTag(tags: FiturOsm["tags"]): string | null {
  const lengkap = tags["addr:full"]?.trim();
  if (lengkap) return lengkap;
  const nomor = tags["addr:housenumber"]?.trim();
  const jalan = [
    tags["addr:street"]?.trim(),
    nomor && (/^no/i.test(nomor) ? nomor : `No. ${nomor}`),
  ]
    .filter(Boolean)
    .join(" ");
  const bagian = [jalan, tags["addr:city"]?.trim()].filter(Boolean);
  return bagian.length > 0 ? bagian.join(", ") : null;
}

/** Nilai dari OSM, kecuali Pengguna sudah mengoreksi `kolom`; nilai koreksinya dipertahankan. */
function kecualiDikoreksi(kolom: KolomDikoreksi, namaKolomSql: string) {
  const c = sql.identifier(namaKolomSql);
  return sql`case when ${kolom} = any(${tempat.kolomDikoreksi}) then ${tempat}.${c} else excluded.${c} end`;
}

/**
 * Inti impor OSM (ADR 0002): mengubah fitur OSM menjadi Tempat Terverifikasi lewat
 * upsert berdasarkan id OSM.
 */
export async function imporTempatOsm(
  db: Db,
  fitur: Iterable<FiturOsm>,
  opsi: OpsiImpor,
): Promise<HasilImpor> {
  const hasil: HasilImpor = { dibuat: 0, diperbarui: 0, disembunyikan: 0, dilewati: 0 };
  const baris: (typeof tempat.$inferInsert)[] = [];
  const terlihat = new Set<string>();
  for (const f of fitur) {
    // osmium bisa mengekspor satu way tertutup dua kali (garis dan area); ambil yang pertama.
    const kunci = `${f.tipe}/${f.id}`;
    if (terlihat.has(kunci)) continue;
    terlihat.add(kunci);
    const zonaWaktu =
      tempatIbadahMuslim(f.tags) && zonaWaktuDariKoordinat(f.lokasi.lat, f.lokasi.lng);
    if (!zonaWaktu) {
      hasil.dilewati++;
      continue;
    }
    const nama = f.tags.name?.trim() || "Masjid";
    baris.push({
      osmTipe: f.tipe,
      osmId: f.id,
      nama,
      jenis: tebakJenis(nama),
      lokasi: { x: f.lokasi.lng, y: f.lokasi.lat },
      zonaWaktu,
      alamat: alamatDariTag(f.tags),
      referensiCommons: f.tags.wikimedia_commons ?? null,
      status: "terverifikasi",
      osmTerakhirDilihat: opsi.waktu,
      dibuatPada: opsi.waktu,
    });
  }
  await db.transaction(async (tx) => {
    for (let i = 0; i < baris.length; i += UKURAN_BATCH) {
      const tersimpan = await tx
        .insert(tempat)
        .values(baris.slice(i, i + UKURAN_BATCH))
        .onConflictDoUpdate({
          target: [tempat.osmTipe, tempat.osmId],
          set: {
            nama: kecualiDikoreksi("nama", "nama"),
            jenis: kecualiDikoreksi("jenis", "jenis"),
            alamat: kecualiDikoreksi("alamat", "alamat"),
            lokasi: kecualiDikoreksi("lokasi", "lokasi"),
            // Zona waktu mengikuti lokasi: bila lokasi dikoreksi, zonanya ikut dipertahankan.
            zonaWaktu: kecualiDikoreksi("lokasi", "zona_waktu"),
            referensiCommons: kecualiDikoreksi("referensiCommons", "referensi_commons"),
            osmTerakhirDilihat: sql`excluded.osm_terakhir_dilihat`,
            tersembunyi: false,
          },
        })
        // xmax = 0 hanya pada baris yang baru dibuat oleh INSERT ini.
        .returning({ baru: sql<boolean>`(xmax = 0)` });
      for (const { baru } of tersimpan) {
        if (baru) hasil.dibuat++;
        else hasil.diperbarui++;
      }
    }

    if (opsi.sembunyikanYangHilang ?? true) {
      const disembunyikan = await tx
        .update(tempat)
        .set({ tersembunyi: true })
        .where(
          and(
            isNotNull(tempat.osmId),
            lt(tempat.osmTerakhirDilihat, opsi.waktu),
            eq(tempat.tersembunyi, false),
            not(punyaKajian),
          ),
        )
        .returning({ id: tempat.id });
      hasil.disembunyikan = disembunyikan.length;
    }

    await tx.insert(imporOsm).values({ waktu: opsi.waktu, sumber: opsi.sumber, ...hasil });
  });
  return hasil;
}

import { lectures, places, type Db } from "@workspace/db";
import type { Tanggal } from "@workspace/jadwal";
import { and, eq, sql, type SQL } from "drizzle-orm";

import type { KajianDenganSesi } from "../kajian/schema.ts";
import { kajianDenganSesi } from "../kajian/sesi.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, latLng, statusTampil } from "../tampil.ts";
import { cocokFilterSesi, syaratFilter, type FilterSesi } from "./filter.ts";

export interface SesiDitemukan {
  sesi: KajianDenganSesi["sesi"][number];
  kajian: Omit<KajianDenganSesi, "sesi">;
  tempat: {
    id: string;
    jenis: "mosque" | "musalla" | "building" | "open_space";
    nama: string;
    alamat: string | null;
    lokasi: { lat: number; lng: number };
    zonaWaktu: "WIB" | "WITA" | "WIT";
    status: "proposed" | "verified";
  };
  /** Jarak garis lurus dari `titik`; 0 bila tidak ada titik. */
  jarakMeter: number;
}

/**
 * Sesi publik di Tempat yang memenuhi `diTempat` (syarat SQL atas `tempat`, misal radius
 * atau bounding box), dalam `rentang` (tanggal lokal Tempat), setelah filter penemuan.
 * Urut jam mulai, lalu jarak dari `titik`. Dipakai Beranda (`sesi.sekitar`) dan Peta.
 */
export async function cariSesi(
  db: Db,
  {
    diTempat,
    rentang,
    filter,
    titik,
  }: {
    diTempat: SQL;
    rentang: { dari: Tanggal; sampai: Tanggal };
    filter?: FilterSesi;
    titik?: SQL;
  },
): Promise<SesiDitemukan[]> {
  const jarak = titik
    ? sql<number>`ST_Distance(${places.location}::geography, ${titik})`
    : sql<number>`0`;
  const baris = await db
    .select({ kajian: lectures, tempat: places, jarak })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(KAJIAN_DAN_TEMPAT_TAMPIL, syaratFilter(filter), diTempat));

  const perKajian = new Map(baris.map((b) => [b.kajian.id, b]));
  const daftar = await kajianDenganSesi(
    db,
    baris.map((b) => ({
      kajian: b.kajian,
      tempat: { ...latLng(b.tempat.location), zonaWaktu: b.tempat.timeZone },
    })),
    rentang,
  );

  const sesi = daftar.flatMap(({ sesi: semua, ...k }) => {
    const b = perKajian.get(k.id)!;
    return semua
      .filter((s) => cocokFilterSesi(s, filter))
      .map((s) => ({
        sesi: s,
        kajian: k,
        tempat: {
          id: b.tempat.id,
          jenis: b.tempat.kind,
          nama: b.tempat.name,
          alamat: b.tempat.address,
          lokasi: latLng(b.tempat.location),
          zonaWaktu: b.tempat.timeZone,
          status: statusTampil(b.tempat.status),
        },
        jarakMeter: Number(b.jarak),
      }));
  });
  return sesi.toSorted(
    (a, b) => a.sesi.mulai.localeCompare(b.sesi.mulai) || a.jarakMeter - b.jarakMeter,
  );
}

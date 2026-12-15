import { ORPCError } from "@orpc/server";
import { tempat } from "@workspace/db";
import { and, eq, type SQL } from "drizzle-orm";
import { z } from "zod";

import type { AppContext } from "../context.ts";
import { publik } from "../procedures.ts";

export const TipeOsmSchema = z.enum(["node", "way", "relation"]);

export const TempatSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["masjid", "musholla", "gedung", "ruang_terbuka"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  lokasi: z.object({ lng: z.number(), lat: z.number() }),
  zonaWaktu: z.enum(["WIB", "WITA", "WIT"]),
  status: z.enum(["usulan", "terverifikasi", "ditolak"]),
  /** Asal OpenStreetMap, untuk Tempat hasil impor. */
  osm: z.object({ tipe: TipeOsmSchema, id: z.number().int() }).nullable(),
  /** Tag `wikimedia_commons` (File:… atau Category:…), sumber Foto Arsip. */
  referensiCommons: z.string().nullable(),
});

export type Tempat = z.infer<typeof TempatSchema>;

/** Tempat yang terlihat publik (tidak tersembunyi), atau NOT_FOUND. */
async function cariTempat(db: AppContext["db"], where: SQL | undefined): Promise<Tempat> {
  const [row] = await db
    .select()
    .from(tempat)
    .where(and(where, eq(tempat.tersembunyi, false)));
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
  return {
    id: row.id,
    jenis: row.jenis,
    nama: row.nama,
    alamat: row.alamat,
    lokasi: { lng: row.lokasi.x, lat: row.lokasi.y },
    zonaWaktu: row.zonaWaktu,
    status: row.status,
    osm: row.osmTipe && row.osmId !== null ? { tipe: row.osmTipe, id: row.osmId } : null,
    referensiCommons: row.referensiCommons,
  };
}

const detail = publik
  .input(z.object({ id: z.uuid() }))
  .output(TempatSchema)
  .handler(({ input, context }) => cariTempat(context.db, eq(tempat.id, input.id)));

/** Tempat hasil impor menurut elemen OSM asalnya (misal dari tautan openstreetmap.org). */
const dariOsm = publik
  .input(z.object({ tipe: TipeOsmSchema, id: z.number().int().positive() }))
  .output(TempatSchema)
  .handler(({ input, context }) =>
    cariTempat(context.db, and(eq(tempat.osmTipe, input.tipe), eq(tempat.osmId, input.id))),
  );

export const tempatRouter = { detail, dariOsm };

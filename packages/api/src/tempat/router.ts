import { ORPCError } from "@orpc/server";
import { tempat } from "@workspace/db";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { publik } from "../procedures.ts";

export const TempatSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["masjid", "musholla", "gedung", "ruang_terbuka"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  lokasi: z.object({ lng: z.number(), lat: z.number() }),
  zonaWaktu: z.enum(["WIB", "WITA", "WIT"]),
  status: z.enum(["usulan", "terverifikasi", "ditolak"]),
});

export type Tempat = z.infer<typeof TempatSchema>;

const detail = publik
  .input(z.object({ id: z.uuid() }))
  .output(TempatSchema)
  .handler(async ({ input, context }) => {
    const [row] = await context.db.select().from(tempat).where(eq(tempat.id, input.id));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
    return {
      id: row.id,
      jenis: row.jenis,
      nama: row.nama,
      alamat: row.alamat,
      lokasi: { lng: row.lokasi.x, lat: row.lokasi.y },
      zonaWaktu: row.zonaWaktu,
      status: row.status,
    };
  });

export const tempatRouter = { detail };

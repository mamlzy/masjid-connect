import { ORPCError } from "@orpc/server";
import { kajian, tempat } from "@workspace/db";
import { pekanDari, tanggalLokal } from "@workspace/jadwal";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { HariSchema, KajianDenganSesiSchema, TanggalSchema } from "../kajian/schema.ts";
import { KAJIAN_TAMPIL, kajianDenganSesi } from "../kajian/sesi.ts";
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

export const DetailTempatSchema = TempatSchema.extend({
  /** Tanggal hari ini di Tempat (menurut jam konteks). */
  hariIni: TanggalSchema,
  /** Senin sampai Ahad pekan yang diminta. */
  pekan: z.array(z.object({ tanggal: TanggalSchema, hari: HariSchema })),
  /** Kajian yang punya Sesi di pekan itu, beserta Sesi-nya (Perubahan sudah diterapkan). */
  kajian: z.array(KajianDenganSesiSchema),
});

const detail = publik
  .input(
    z.object({
      id: z.uuid(),
      /** Tanggal mana pun dalam pekan yang diminta; default hari ini di Tempat. */
      tanggal: TanggalSchema.optional(),
    }),
  )
  .output(DetailTempatSchema)
  .handler(async ({ input, context }) => {
    const [row] = await context.db.select().from(tempat).where(eq(tempat.id, input.id));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });

    const lokasi = { lng: row.lokasi.x, lat: row.lokasi.y };
    const jadwalTempat = { ...lokasi, zonaWaktu: row.zonaWaktu };
    const hariIni = tanggalLokal(context.clock.now(), row.zonaWaktu);
    const pekan = pekanDari(input.tanggal ?? hariIni);

    const barisKajian = await context.db
      .select()
      .from(kajian)
      .where(and(eq(kajian.tempatId, row.id), KAJIAN_TAMPIL));

    return {
      id: row.id,
      jenis: row.jenis,
      nama: row.nama,
      alamat: row.alamat,
      lokasi,
      zonaWaktu: row.zonaWaktu,
      status: row.status,
      hariIni,
      pekan,
      kajian: await kajianDenganSesi(
        context.db,
        barisKajian.map((k) => ({ kajian: k, tempat: jadwalTempat })),
        { dari: pekan[0]!.tanggal, sampai: pekan[6]!.tanggal },
      ),
    };
  });

export const tempatRouter = { detail };

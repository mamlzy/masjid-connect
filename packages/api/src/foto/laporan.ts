import { alasanLaporan, fotoJamaah, laporan, pengguna, tempat, type Db } from "@workspace/db";
import { aliasedTable, and, asc, eq, inArray, min } from "drizzle-orm";
import { z } from "zod";

import type { PhotoStorage } from "../context.ts";

const PenggunaRingkasSchema = z.object({ id: z.string(), namaTampilan: z.string() });

/** Satu Foto Jamaah beserta Laporan yang belum ditinjau, untuk antrean Admin. */
export const LaporanFotoSchema = z.object({
  foto: z.object({
    id: z.uuid(),
    url: z.string(),
    tempat: z.object({ id: z.uuid(), nama: z.string() }),
    pengunggah: PenggunaRingkasSchema.extend({ ditahan: z.boolean() }),
    dibuatPada: z.iso.datetime({ offset: true }),
  }),
  laporan: z.array(
    z.object({
      id: z.uuid(),
      alasan: z.enum(alasanLaporan.enumValues),
      catatan: z.string().nullable(),
      pelapor: PenggunaRingkasSchema,
      dibuatPada: z.iso.datetime({ offset: true }),
    }),
  ),
});
export type LaporanFoto = z.infer<typeof LaporanFotoSchema>;

/**
 * Foto yang punya Laporan menunggu, yang paling lama dilaporkan dulu. Foto akun Ditahan
 * ikut tampil di sini (Admin tetap perlu melihatnya).
 */
export async function daftarLaporanFoto(
  db: Db,
  storage: PhotoStorage,
  batas: number,
): Promise<LaporanFoto[]> {
  const menunggu = and(eq(laporan.status, "menunggu"), eq(fotoJamaah.status, "tampil"));
  const foto = await db
    .select({
      id: fotoJamaah.id,
      kunci: fotoJamaah.kunci,
      dibuatPada: fotoJamaah.dibuatPada,
      tempatId: tempat.id,
      tempatNama: tempat.nama,
      pengunggahId: pengguna.id,
      pengunggahNama: pengguna.namaTampilan,
      pengunggahDitahan: pengguna.ditahan,
      pertama: min(laporan.dibuatPada),
    })
    .from(laporan)
    .innerJoin(fotoJamaah, eq(fotoJamaah.id, laporan.fotoId))
    .innerJoin(tempat, eq(tempat.id, fotoJamaah.tempatId))
    .innerJoin(pengguna, eq(pengguna.id, fotoJamaah.pengunggahId))
    .where(menunggu)
    .groupBy(fotoJamaah.id, tempat.id, pengguna.id)
    .orderBy(asc(min(laporan.dibuatPada)), asc(fotoJamaah.id))
    .limit(batas);
  if (!foto.length) return [];

  const pelapor = aliasedTable(pengguna, "pelapor");
  const rows = await db
    .select({
      id: laporan.id,
      fotoId: laporan.fotoId,
      alasan: laporan.alasan,
      catatan: laporan.catatan,
      dibuatPada: laporan.dibuatPada,
      pelaporId: pelapor.id,
      pelaporNama: pelapor.namaTampilan,
    })
    .from(laporan)
    .innerJoin(pelapor, eq(pelapor.id, laporan.pelaporId))
    .where(
      and(
        eq(laporan.status, "menunggu"),
        inArray(
          laporan.fotoId,
          foto.map((f) => f.id),
        ),
      ),
    )
    .orderBy(asc(laporan.dibuatPada), asc(laporan.id));

  return foto.map((f) => ({
    foto: {
      id: f.id,
      url: storage.publicUrl(f.kunci),
      tempat: { id: f.tempatId, nama: f.tempatNama },
      pengunggah: {
        id: f.pengunggahId,
        namaTampilan: f.pengunggahNama,
        ditahan: f.pengunggahDitahan,
      },
      dibuatPada: f.dibuatPada.toISOString(),
    },
    laporan: rows
      .filter((r) => r.fotoId === f.id)
      .map((r) => ({
        id: r.id,
        alasan: r.alasan,
        catatan: r.catatan,
        pelapor: { id: r.pelaporId, namaTampilan: r.pelaporNama },
        dibuatPada: r.dibuatPada.toISOString(),
      })),
  }));
}

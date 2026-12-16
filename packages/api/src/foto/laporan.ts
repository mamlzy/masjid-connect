import { ORPCError } from "@orpc/server";
import {
  reportReason,
  communityPhotos,
  reports,
  users,
  places,
  type Db,
  type Tx,
} from "@workspace/db";
import { aliasedTable, and, asc, eq, inArray, min } from "drizzle-orm";
import { z } from "zod";

import type { PhotoStorage } from "../context.ts";
import { periksaDitahan } from "../konfirmasi/verifikasi.ts";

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
      alasan: z.enum(reportReason.enumValues),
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
  const menunggu = and(eq(reports.status, "open"), eq(communityPhotos.status, "visible"));
  const foto = await db
    .select({
      id: communityPhotos.id,
      kunci: communityPhotos.storageKey,
      dibuatPada: communityPhotos.createdAt,
      tempatId: places.id,
      tempatNama: places.name,
      pengunggahId: users.id,
      pengunggahNama: users.displayName,
      pengunggahDitahan: users.onHold,
      pertama: min(reports.createdAt),
    })
    .from(reports)
    .innerJoin(communityPhotos, eq(communityPhotos.id, reports.photoId))
    .innerJoin(places, eq(places.id, communityPhotos.placeId))
    .innerJoin(users, eq(users.id, communityPhotos.uploaderId))
    .where(menunggu)
    .groupBy(communityPhotos.id, places.id, users.id)
    .orderBy(asc(min(reports.createdAt)), asc(communityPhotos.id))
    .limit(batas);
  if (!foto.length) return [];

  const pelapor = aliasedTable(users, "pelapor");
  const rows = await db
    .select({
      id: reports.id,
      fotoId: reports.photoId,
      alasan: reports.reason,
      catatan: reports.note,
      dibuatPada: reports.createdAt,
      pelaporId: pelapor.id,
      pelaporNama: pelapor.displayName,
    })
    .from(reports)
    .innerJoin(pelapor, eq(pelapor.id, reports.reporterId))
    .where(
      and(
        eq(reports.status, "open"),
        inArray(
          reports.photoId,
          foto.map((f) => f.id),
        ),
      ),
    )
    .orderBy(asc(reports.createdAt), asc(reports.id));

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

/** Tandai semua Laporan menunggu untuk foto ini sudah ditinjau. Jumlah yang ditandai. */
async function tandaiDitinjau(tx: Tx, fotoId: string, sekarang: Date): Promise<number> {
  const rows = await tx
    .update(reports)
    .set({ status: "reviewed", reviewedAt: sekarang })
    .where(and(eq(reports.photoId, fotoId), eq(reports.status, "open")))
    .returning({ id: reports.id });
  return rows.length;
}

/**
 * Hapus Foto Jamaah atas Laporan: foto langsung hilang dari publik, Laporannya selesai, dan
 * pengunggahnya diperiksa untuk aturan Ditahan. Berkasnya dibuang pemanggil setelah
 * transaksi berhasil (kuncinya dikembalikan).
 */
export async function hapusFotoDilaporkan(
  tx: Tx,
  fotoId: string,
  sekarang: Date,
): Promise<{ kunci: string }> {
  const [foto] = await tx
    .select({ kunci: communityPhotos.storageKey, pengunggahId: communityPhotos.uploaderId })
    .from(communityPhotos)
    .where(and(eq(communityPhotos.id, fotoId), eq(communityPhotos.status, "visible")))
    .for("update");
  if (!foto) throw new ORPCError("NOT_FOUND", { message: "Foto tidak ditemukan" });
  await tx
    .update(communityPhotos)
    .set({ status: "removed", removedAt: sekarang })
    .where(eq(communityPhotos.id, fotoId));
  await tandaiDitinjau(tx, fotoId, sekarang);
  await periksaDitahan(tx, foto.pengunggahId);
  return { kunci: foto.kunci };
}

/** Abaikan Laporan sebuah foto: foto tetap tampil, Laporannya selesai. */
export async function abaikanLaporan(tx: Tx, fotoId: string, sekarang: Date): Promise<void> {
  if (!(await tandaiDitinjau(tx, fotoId, sekarang))) {
    throw new ORPCError("NOT_FOUND", { message: "Laporan tidak ditemukan" });
  }
}

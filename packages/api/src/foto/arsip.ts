import { fotoArsip, sinkronFotoArsip, tempat, type Db } from "@workspace/db";
import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { thumbnailCommons, type SumberCommons } from "./commons.ts";

export const FotoArsipSchema = z.object({
  berkas: z.string(),
  /** Thumbnail dari Commons; gambar tidak pernah disimpan di VPS. */
  thumbnail: z.string(),
  /** Halaman berkas di Commons, untuk tautan atribusi. */
  halaman: z.string(),
  pembuat: z.string().nullable(),
  lisensi: z.string().nullable(),
  lisensiUrl: z.string().nullable(),
  lebar: z.number().int(),
  tinggi: z.number().int(),
});
export type FotoArsip = z.infer<typeof FotoArsipSchema>;

/** Foto Arsip sebuah Tempat, sesuai urutan dari Commons. */
export async function muatFotoArsip(db: Db, tempatId: string): Promise<FotoArsip[]> {
  const rows = await db
    .select()
    .from(fotoArsip)
    .where(eq(fotoArsip.tempatId, tempatId))
    .orderBy(asc(fotoArsip.urutan));
  return rows.map((r) => ({
    berkas: r.berkas,
    thumbnail: thumbnailCommons(r.berkas),
    halaman: r.halaman,
    pembuat: r.pembuat,
    lisensi: r.lisensi,
    lisensiUrl: r.lisensiUrl,
    lebar: r.lebar,
    tinggi: r.tinggi,
  }));
}

export interface HasilSinkronArsip {
  /** Tempat yang ditelusuri ke Commons. */
  disinkron: number;
  /** Tempat yang referensinya dihapus, sehingga Foto Arsipnya dibuang. */
  dibersihkan: number;
  /** Tempat yang gagal ditelusuri (dicoba lagi pada sinkron berikutnya). */
  gagal: number;
}

/**
 * Sinkronkan Foto Arsip: telusuri referensi Commons yang belum pernah atau sudah berubah
 * sejak sinkron terakhir, dan buang Foto Arsip Tempat yang referensinya hilang. Dipanggil
 * setelah impor OSM (`pnpm osm:impor`) atau sendiri (`pnpm foto:arsip`).
 */
export async function sinkronkanFotoArsip(
  db: Db,
  sumber: SumberCommons,
  { waktu, batas = 5000 }: { waktu: Date; batas?: number },
): Promise<HasilSinkronArsip> {
  const dibersihkan = await db.transaction(async (tx) => {
    const usang = await tx
      .select({ id: sinkronFotoArsip.tempatId })
      .from(sinkronFotoArsip)
      .innerJoin(tempat, eq(tempat.id, sinkronFotoArsip.tempatId))
      .where(isNull(tempat.referensiCommons));
    for (const { id } of usang) {
      await tx.delete(fotoArsip).where(eq(fotoArsip.tempatId, id));
      await tx.delete(sinkronFotoArsip).where(eq(sinkronFotoArsip.tempatId, id));
    }
    return usang.length;
  });

  const perlu = await db
    .select({ id: tempat.id, referensi: tempat.referensiCommons })
    .from(tempat)
    .leftJoin(sinkronFotoArsip, eq(sinkronFotoArsip.tempatId, tempat.id))
    .where(
      and(
        isNotNull(tempat.referensiCommons),
        or(
          isNull(sinkronFotoArsip.tempatId),
          ne(sinkronFotoArsip.referensi, sql`${tempat.referensiCommons}`),
        ),
      ),
    )
    .orderBy(asc(tempat.id))
    .limit(batas);

  let disinkron = 0;
  let gagal = 0;
  for (const { id, referensi } of perlu) {
    let berkas;
    try {
      berkas = await sumber.berkas(referensi!);
    } catch (e) {
      gagal += 1;
      console.warn(`[foto arsip] ${referensi}: ${(e as Error).message}`);
      continue;
    }
    await db.transaction(async (tx) => {
      await tx.delete(fotoArsip).where(eq(fotoArsip.tempatId, id));
      if (berkas.length) {
        await tx
          .insert(fotoArsip)
          .values(berkas.map((b, urutan) => ({ ...b, tempatId: id, urutan })));
      }
      await tx
        .insert(sinkronFotoArsip)
        .values({ tempatId: id, referensi: referensi!, disinkronPada: waktu })
        .onConflictDoUpdate({
          target: sinkronFotoArsip.tempatId,
          set: { referensi: referensi!, disinkronPada: waktu },
        });
    });
    disinkron += 1;
  }
  return { disinkron, dibersihkan, gagal };
}

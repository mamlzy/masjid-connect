import { ORPCError } from "@orpc/server";
import { fotoJamaah, type Db } from "@workspace/db";
import { and, count, eq, gt, sql } from "drizzle-orm";

import type { Tx } from "../konfirmasi/target.ts";

/** Batas Foto Jamaah per akun per 24 jam (ADR 0005). Foto yang dihapus tetap dihitung. */
export const BATAS_FOTO_HARIAN = 5;

const SEHARI = 24 * 60 * 60_000;

export interface JatahFoto {
  batas: number;
  terpakai: number;
  sisa: number;
}

/** Jatah Foto Jamaah Pengguna dalam 24 jam terakhir menurut jam konteks. */
export async function hitungJatahFoto(
  db: Db | Tx,
  penggunaId: string,
  sekarang: Date,
): Promise<JatahFoto> {
  const sejak = new Date(sekarang.getTime() - SEHARI);
  const [r] = await db
    .select({ n: count() })
    .from(fotoJamaah)
    .where(and(eq(fotoJamaah.pengunggahId, penggunaId), gt(fotoJamaah.dibuatPada, sejak)));
  const terpakai = r?.n ?? 0;
  return {
    batas: BATAS_FOTO_HARIAN,
    terpakai,
    sisa: Math.max(0, BATAS_FOTO_HARIAN - terpakai),
  };
}

/**
 * Pastikan masih ada jatah untuk satu foto. Panggil di dalam transaksi penyimpanannya:
 * kunci per Pengguna mencegah unggahan bersamaan melewati batas.
 */
export async function pakaiJatahFoto(tx: Tx, penggunaId: string, sekarang: Date): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`foto:${penggunaId}`}))`);
  const jatah = await hitungJatahFoto(tx, penggunaId, sekarang);
  if (jatah.sisa > 0) return;
  throw new ORPCError("TOO_MANY_REQUESTS", {
    message: `Batas ${jatah.batas} foto per hari sudah tercapai. Coba lagi besok.`,
  });
}

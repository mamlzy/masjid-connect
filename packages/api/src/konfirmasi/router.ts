import { ORPCError } from "@orpc/server";
import { confirmations, type Db, type Tx } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { butuhLogin, publik } from "../procedures.ts";
import { JENIS_TARGET, TARGET_KONFIRMASI, type JenisTarget } from "./target.ts";
import { evaluasi, hitungKonfirmasi } from "./verifikasi.ts";

export const NilaiKonfirmasiSchema = z.enum(["correct", "incorrect"]);
export const JenisTargetSchema = z.enum(JENIS_TARGET);

/** Keadaan Konfirmasi sebuah Usulan, dilihat dari Pengguna yang meminta. */
export const RingkasanKonfirmasiSchema = z.object({
  id: z.uuid(),
  status: z.enum(["proposed", "verified", "rejected"]),
  /** Jumlah Konfirmasi benar dan tidak sesuai (akun Ditahan tidak dihitung). */
  benar: z.number().int(),
  tidakSesuai: z.number().int(),
  /** Konfirmasi milik Pengguna ini; null bila belum memberi atau anonim. */
  saya: NilaiKonfirmasiSchema.nullable(),
  /** Pengguna ini pengusulnya, jadi tidak bisa mengonfirmasi. */
  usulanSaya: z.boolean(),
});

export type RingkasanKonfirmasi = z.infer<typeof RingkasanKonfirmasiSchema>;

/**
 * Beri atau ubah Konfirmasi atas Usulan milik orang lain. Satu Konfirmasi per Pengguna
 * per target; mengirim lagi menggantinya. Bila ambang tercapai, statusnya langsung
 * berpindah (Terverifikasi atau Ditolak). Data yang sudah diputuskan (Terverifikasi,
 * termasuk Tempat dari OSM) tidak menerima Konfirmasi lagi, jadi Mata Jamaah hanya
 * menghitung Konfirmasi yang diberikan sebelum keputusan.
 */
const beri = butuhLogin
  .input(z.object({ jenis: JenisTargetSchema, id: z.uuid(), nilai: NilaiKonfirmasiSchema }))
  .output(RingkasanKonfirmasiSchema)
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const penggunaId = context.pengguna.id;
    return context.db.transaction(async (tx) => {
      const [target] = await TARGET_KONFIRMASI[input.jenis].muat(tx, [input.id], true);
      if (!target) throw new ORPCError("NOT_FOUND", { message: "Data tidak ditemukan" });
      if (target.pengusulId === penggunaId) {
        throw new ORPCError("FORBIDDEN", {
          message: "Kamu tidak bisa mengonfirmasi Usulanmu sendiri",
        });
      }
      if (target.status !== "proposed") {
        throw new ORPCError("CONFLICT", {
          message: "Data ini sudah Terverifikasi, tidak perlu Konfirmasi lagi",
        });
      }

      await tx
        .insert(confirmations)
        .values({
          targetKind: input.jenis,
          targetId: input.id,
          userId: penggunaId,
          verdict: input.nilai,
          createdAt: sekarang,
          updatedAt: sekarang,
        })
        .onConflictDoUpdate({
          target: [confirmations.targetKind, confirmations.targetId, confirmations.userId],
          set: { verdict: input.nilai, updatedAt: sekarang },
        });

      const status = await evaluasi(tx, input.jenis, target);
      const [ringkas] = await ringkasan(tx, input.jenis, [{ ...target, status }], penggunaId);
      return ringkas!;
    });
  });

/** Keadaan Konfirmasi beberapa data sekaligus (misal semua Usulan di detail Tempat). */
const lihat = publik
  .input(z.object({ jenis: JenisTargetSchema, ids: z.array(z.uuid()).max(100) }))
  .output(z.array(RingkasanKonfirmasiSchema))
  .handler(async ({ input, context }) => {
    if (!input.ids.length) return [];
    const target = await TARGET_KONFIRMASI[input.jenis].muat(context.db, input.ids);
    return ringkasan(context.db, input.jenis, target, context.pengguna?.id ?? null);
  });

async function ringkasan(
  db: Db | Tx,
  jenis: JenisTarget,
  target: { id: string; status: RingkasanKonfirmasi["status"]; pengusulId: string | null }[],
  penggunaId: string | null,
): Promise<RingkasanKonfirmasi[]> {
  const ids = target.map((t) => t.id);
  const hitungan = await hitungKonfirmasi(db, jenis, ids);
  const milikSaya = new Map(
    penggunaId && ids.length
      ? (
          await db
            .select({ id: confirmations.targetId, nilai: confirmations.verdict })
            .from(confirmations)
            .where(
              and(
                eq(confirmations.targetKind, jenis),
                inArray(confirmations.targetId, ids),
                eq(confirmations.userId, penggunaId),
              ),
            )
        ).map((r) => [r.id, r.nilai])
      : [],
  );
  return target.map((t) => ({
    id: t.id,
    status: t.status,
    ...hitungan.get(t.id)!,
    saya: milikSaya.get(t.id) ?? null,
    usulanSaya: penggunaId !== null && t.pengusulId === penggunaId,
  }));
}

export const konfirmasiRouter = { beri, lihat };

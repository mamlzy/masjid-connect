import { ORPCError } from "@orpc/server";
import { kajian, pemateri, perubahan, tempat, usulanEdit, type Db } from "@workspace/db";
import { and, count, eq, gt, sql } from "drizzle-orm";

import type { Pengguna } from "../context.ts";

/** Batas Usulan per 24 jam, semua jenis digabung (ADR 0005). */
export const BATAS_USULAN_HARIAN = 20;
/** Batas untuk akun yang umurnya belum 24 jam. */
export const BATAS_USULAN_AKUN_BARU = 5;

const SEHARI = 24 * 60 * 60_000;

/**
 * Tabel yang barisnya adalah Usulan milik `pengusulId`. Tiket yang menambah jenis Usulan
 * (Perubahan, Usulan Edit) menambahkan tabelnya di sini dan memanggil
 * `pakaiJatahUsulan` sebelum menyimpan. Setiap tabel wajib mengisi `dibuatPada` dari
 * `context.clock`, bukan default database.
 */
const SUMBER_USULAN = [kajian, pemateri, tempat, perubahan, usulanEdit];

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface JatahUsulan {
  batas: number;
  terpakai: number;
  sisa: number;
  /** Akun berumur < 24 jam, sehingga batasnya lebih kecil. */
  akunBaru: boolean;
}

/** Jatah Usulan Pengguna dalam 24 jam terakhir menurut jam konteks. */
export async function hitungJatahUsulan(
  db: Db | Tx,
  pengguna: Pengguna,
  sekarang: Date,
): Promise<JatahUsulan> {
  const sejak = new Date(sekarang.getTime() - SEHARI);
  const jumlah = await Promise.all(
    SUMBER_USULAN.map(async (t) => {
      const [r] = await db
        .select({ n: count() })
        .from(t)
        .where(and(eq(t.pengusulId, pengguna.id), gt(t.dibuatPada, sejak)));
      return r?.n ?? 0;
    }),
  );
  const terpakai = jumlah.reduce((a, b) => a + b, 0);
  const akunBaru = sekarang.getTime() - pengguna.dibuatPada.getTime() < SEHARI;
  const batas = akunBaru ? BATAS_USULAN_AKUN_BARU : BATAS_USULAN_HARIAN;
  return { batas, terpakai, sisa: Math.max(0, batas - terpakai), akunBaru };
}

/**
 * Pastikan Pengguna masih punya jatah untuk `jumlah` Usulan baru. Panggil di dalam
 * transaksi yang sama dengan penyimpanannya: kunci per Pengguna mencegah dua permintaan
 * bersamaan melewati batas. Melempar TOO_MANY_REQUESTS bila jatah tidak cukup.
 */
export async function pakaiJatahUsulan(
  tx: Tx,
  pengguna: Pengguna,
  sekarang: Date,
  jumlah: number,
): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`usulan:${pengguna.id}`}))`);
  const jatah = await hitungJatahUsulan(tx, pengguna, sekarang);
  if (jatah.terpakai + jumlah <= jatah.batas) return;
  throw new ORPCError("TOO_MANY_REQUESTS", {
    message: jatah.akunBaru
      ? `Akun baru dibatasi ${jatah.batas} Usulan per hari. Coba lagi besok.`
      : `Batas ${jatah.batas} Usulan per hari sudah tercapai. Coba lagi besok.`,
  });
}

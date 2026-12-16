import { ORPCError } from "@orpc/server";
import {
  lectures,
  speakers,
  exceptions,
  places,
  editProposals,
  type Db,
  type Tx,
} from "@workspace/db";
import { and, count, eq, gt, sql } from "drizzle-orm";

import type { User } from "../context.ts";

/** Batas Usulan per 24 jam, semua jenis digabung (ADR 0005). */
export const DAILY_PROPOSAL_LIMIT = 20;
/** Batas untuk akun yang umurnya belum 24 jam. */
export const NEW_ACCOUNT_PROPOSAL_LIMIT = 5;

const ONE_DAY = 24 * 60 * 60_000;

/**
 * Tabel yang barisnya adalah Usulan milik `pengusulId`. Tiket yang menambah jenis Usulan
 * (Perubahan, Usulan Edit) menambahkan tabelnya di sini dan memanggil
 * `pakaiJatahUsulan` sebelum menyimpan. Setiap tabel wajib mengisi `dibuatPada` dari
 * `context.clock`, bukan default database.
 */
const PROPOSAL_SOURCES = [lectures, speakers, places, exceptions, editProposals];

export interface ProposalQuota {
  limit: number;
  used: number;
  remaining: number;
  /** Akun berumur < 24 jam, sehingga batasnya lebih kecil. */
  newAccount: boolean;
}

/** Jatah Usulan Pengguna dalam 24 jam terakhir menurut jam konteks. */
export async function countProposalQuota(
  db: Db | Tx,
  user: User,
  now: Date,
): Promise<ProposalQuota> {
  const since = new Date(now.getTime() - ONE_DAY);
  // Berurutan: `db` bisa berupa transaksi, yang hanya punya satu koneksi.
  let used = 0;
  for (const t of PROPOSAL_SOURCES) {
    const [r] = await db
      .select({ n: count() })
      .from(t)
      .where(and(eq(t.proposerId, user.id), gt(t.createdAt, since)));
    used += r?.n ?? 0;
  }
  const newAccount = now.getTime() - user.createdAt.getTime() < ONE_DAY;
  const limit = newAccount ? NEW_ACCOUNT_PROPOSAL_LIMIT : DAILY_PROPOSAL_LIMIT;
  return { limit, used, remaining: Math.max(0, limit - used), newAccount };
}

/**
 * Pastikan Pengguna masih punya jatah untuk `jumlah` Usulan baru. Panggil di dalam
 * transaksi yang sama dengan penyimpanannya: kunci per Pengguna mencegah dua permintaan
 * bersamaan melewati batas. Melempar TOO_MANY_REQUESTS bila jatah tidak cukup.
 */
export async function useProposalQuota(
  tx: Tx,
  user: User,
  now: Date,
  amount: number,
): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`usulan:${user.id}`}))`);
  const quota = await countProposalQuota(tx, user, now);
  if (quota.used + amount <= quota.limit) return;
  throw new ORPCError("TOO_MANY_REQUESTS", {
    message: quota.newAccount
      ? `Akun baru dibatasi ${quota.limit} Usulan per hari. Coba lagi besok.`
      : `Batas ${quota.limit} Usulan per hari sudah tercapai. Coba lagi besok.`,
  });
}

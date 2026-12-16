import {
  communityPhotos,
  lectures,
  confirmations,
  badges,
  users,
  exceptions,
  places,
  editProposals,
  type Db,
  type Tx,
} from "@workspace/db";
import { BADGES, type BadgeKind } from "@workspace/db/badges";
import { and, count, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";

import type { TargetKind } from "../confirmation/target.ts";

/** Jumlah kontribusi Terverifikasi satu Pengguna. Usulan dan Ditolak tidak dihitung. */
export interface ContributionCounts {
  /** Kajian usulannya yang Terverifikasi. */
  lecture: number;
  /** Tempat baru usulannya yang Terverifikasi. */
  place: number;
  /** Perubahan catatannya yang Terverifikasi. */
  exception: number;
  /** Usulan Edit-nya yang Terverifikasi. */
  editProposal: number;
  /** Konfirmasi yang sejalan dengan hasil akhir (benar → Terverifikasi, tidak sesuai → Ditolak). */
  confirmation: number;
  /** Foto Jamaah yang tidak dihapus. */
  photo: number;
}

/** Jumlah mana yang menjadi syarat tiap Lencana. */
const SIZES: Record<BadgeKind, keyof ContributionCounts> = {
  first_step: "lecture",
  pathfinder: "place",
  watchful_eye: "confirmation",
  scribe: "lecture",
  photographer: "photo",
  news_keeper: "exception",
};

export const badgeProgress = (kind: BadgeKind, counts: ContributionCounts) => counts[SIZES[kind]];

/** Tabel target Konfirmasi. Jenis target baru wajib ditambahkan di sini (typecheck). */
const TARGET_TABLES: Record<
  TargetKind,
  typeof lectures | typeof places | typeof exceptions | typeof editProposals
> = {
  lecture: lectures,
  place: places,
  exception: exceptions,
  edit_proposal: editProposals,
};

const subquery = (q: SQL | { getSQL(): SQL }) => sql<number>`(${q})`.mapWith(Number);

/** Jumlah kontribusi Terverifikasi untuk beberapa Pengguna sekaligus. */
export async function countContributions(
  db: Db | Tx,
  userIds: string[],
): Promise<Map<string, ContributionCounts>> {
  if (!userIds.length) return new Map();
  const verified = (
    t: typeof lectures | typeof places | typeof exceptions | typeof editProposals,
  ) =>
    subquery(
      db
        .select({ n: count() })
        .from(t)
        .where(and(eq(t.proposerId, users.id), eq(t.status, "verified"))),
    );
  const finalResult = sql`CASE ${confirmations.verdict} WHEN 'correct' THEN 'verified' ELSE 'rejected' END`;
  const aligned = or(
    ...Object.entries(TARGET_TABLES).map(([kind, t]) =>
      and(
        eq(confirmations.targetKind, kind as TargetKind),
        exists(
          db
            .select({ x: sql`1` })
            .from(t)
            .where(and(eq(t.id, confirmations.targetId), sql`${t.status}::text = ${finalResult}`)),
        ),
      ),
    ),
  );
  const rows = await db
    .select({
      id: users.id,
      lecture: verified(lectures),
      place: verified(places),
      exception: verified(exceptions),
      editProposal: verified(editProposals),
      confirmation: subquery(
        db
          .select({ n: count() })
          .from(confirmations)
          .where(and(eq(confirmations.userId, users.id), aligned)),
      ),
      photo: subquery(
        db
          .select({ n: count() })
          .from(communityPhotos)
          .where(
            and(eq(communityPhotos.uploaderId, users.id), eq(communityPhotos.status, "visible")),
          ),
      ),
    })
    .from(users)
    .where(inArray(users.id, userIds));
  return new Map(rows.map(({ id, ...counts }) => [id, counts]));
}

/**
 * Berikan Lencana yang syaratnya kini terpenuhi kepada Pengguna ini. Lencana yang sudah
 * diraih tidak berubah dan tidak pernah dicabut. Dipanggil di dalam transaksi setiap
 * peristiwa yang bisa menambah kontribusi Terverifikasi: perpindahan status Usulan
 * (`ubahStatus`), Konfirmasi, dan unggah Foto Jamaah.
 *
 * `sekarang` dari jam konteks bila prosedurnya punya; jalur `ubahStatus` tidak membawa
 * jam, jadi memakai waktu transaksi Postgres (hanya untuk tampilan "diraih pada").
 */
export async function checkBadges(tx: Tx, userIds: (string | null)[], now?: Date): Promise<void> {
  const ids = [...new Set(userIds.filter((id): id is string => id !== null))];
  const counts = await countContributions(tx, ids);
  const earned = [...counts].flatMap(([userId, j]) =>
    BADGES.filter((l) => badgeProgress(l.kind, j) >= l.threshold).map((l) => ({
      userId,
      kind: l.kind,
      earnedAt: now ?? sql`now()`,
    })),
  );
  if (earned.length) await tx.insert(badges).values(earned).onConflictDoNothing();
}

/**
 * Setelah sebuah Usulan Terverifikasi atau Ditolak: periksa pengusulnya dan semua
 * Pengguna yang sudah memberi Konfirmasi (Mata Jamaah).
 */
export async function checkTargetBadges(
  tx: Tx,
  kind: TargetKind,
  target: { id: string; proposerId: string | null },
): Promise<void> {
  const giver = await tx
    .select({ id: confirmations.userId })
    .from(confirmations)
    .where(and(eq(confirmations.targetKind, kind), eq(confirmations.targetId, target.id)));
  await checkBadges(tx, [target.proposerId, ...giver.map((p) => p.id)]);
}

/** Lencana yang sudah diraih, per Pengguna. */
export async function loadBadges(
  db: Db | Tx,
  userIds: string[],
): Promise<Map<string, Map<BadgeKind, Date>>> {
  const result = new Map(userIds.map((id) => [id, new Map<BadgeKind, Date>()]));
  if (!userIds.length) return result;
  const rows = await db.select().from(badges).where(inArray(badges.userId, userIds));
  for (const r of rows) result.get(r.userId)?.set(r.kind, r.earnedAt);
  return result;
}

import { communityPhotos, confirmations, settings, users, type Db, type Tx } from "@workspace/db";
import { and, count, eq, inArray } from "drizzle-orm";

import { checkTargetBadges } from "../lencana/kontribusi.ts";
import { announceVerified } from "../notifikasi/terverifikasi.ts";
import {
  TARGET_KINDS,
  REJECTED_SOURCES,
  CONFIRMATION_TARGETS,
  type TargetKind,
  type ProposalStatus,
} from "./target.ts";

/** Ambang verifikasi (ADR 0005). Default dipakai selama Admin belum mengubahnya. */
export interface Thresholds {
  /** Terverifikasi: jumlah Konfirmasi benar minimal sekian ... */
  confirmationThreshold: number;
  /** ... dan skor bersih ≥ ambangSkor. Ditolak: skor bersih ≤ −ambangSkor. */
  scoreThreshold: number;
}

export const DEFAULT_THRESHOLD: Thresholds = { confirmationThreshold: 3, scoreThreshold: 3 };

/** Akun dengan Usulan Ditolak sebanyak ini otomatis Ditahan. */
export const REJECTED_HOLD_LIMIT = 3;
/** Akun dengan Foto Jamaah dihapus Admin sebanyak ini otomatis Ditahan. */
export const REMOVED_PHOTO_HOLD_LIMIT = 2;

export async function readThresholds(db: Db | Tx): Promise<Thresholds> {
  const [row] = await db
    .select({
      confirmationThreshold: settings.confirmationThreshold,
      scoreThreshold: settings.scoreThreshold,
    })
    .from(settings);
  return row ?? DEFAULT_THRESHOLD;
}

export interface ConfirmationCounts {
  correct: number;
  incorrect: number;
}

/**
 * Jumlah Konfirmasi per target. Konfirmasi dari akun Ditahan tidak dihitung (isiannya
 * disembunyikan), tetapi tetap disimpan sehingga berlaku lagi bila Admin memulihkannya.
 */
export async function countConfirmations(
  db: Db | Tx,
  kind: TargetKind,
  ids: string[],
): Promise<Map<string, ConfirmationCounts>> {
  const result = new Map(ids.map((id) => [id, { correct: 0, incorrect: 0 }]));
  if (!ids.length) return result;
  const rows = await db
    .select({ id: confirmations.targetId, value: confirmations.verdict, n: count() })
    .from(confirmations)
    .innerJoin(users, eq(confirmations.userId, users.id))
    .where(
      and(
        eq(confirmations.targetKind, kind),
        inArray(confirmations.targetId, ids),
        eq(users.onHold, false),
      ),
    )
    .groupBy(confirmations.targetId, confirmations.verdict);
  for (const r of rows) {
    const h = result.get(r.id)!;
    if (r.value === "correct") h.correct = r.n;
    else h.incorrect = r.n;
  }
  return result;
}

/** Status yang dicapai Usulan dengan hitungan ini, atau null bila belum mencapai ambang. */
export function statusFromCounts(h: ConfirmationCounts, a: Thresholds): ProposalStatus | null {
  const score = h.correct - h.incorrect;
  if (h.correct >= a.confirmationThreshold && score >= a.scoreThreshold) return "verified";
  if (score <= -a.scoreThreshold) return "rejected";
  return null;
}

/**
 * Hitung ulang satu Usulan dan pindahkan statusnya bila ambang tercapai. Hanya Usulan
 * yang berpindah; Terverifikasi dan Ditolak bersifat tetap (Admin bisa mengubahnya).
 * Panggil di dalam transaksi, setelah baris target dikunci.
 */
export async function evaluate(
  tx: Tx,
  kind: TargetKind,
  target: { id: string; status: ProposalStatus; proposerId: string | null },
  threshold?: Thresholds,
): Promise<ProposalStatus> {
  if (target.status !== "proposed") return target.status;
  const counts = (await countConfirmations(tx, kind, [target.id])).get(target.id)!;
  const newStatus = statusFromCounts(counts, threshold ?? (await readThresholds(tx)));
  if (!newStatus) return target.status;
  await setStatus(tx, kind, target, newStatus);
  return newStatus;
}

/**
 * Tetapkan status Usulan beserta efek ikutannya: Pemateri ikut Terverifikasi bersama
 * Kajian-nya, pengusul diberi notifikasi "Usulanmu Terverifikasi", dan pengusul yang
 * Usulannya Ditolak ≥3 kali menjadi Ditahan. Dipakai alur Konfirmasi dan persetujuan Admin.
 */
export async function setStatus(
  tx: Tx,
  kind: TargetKind,
  target: { id: string; proposerId: string | null },
  status: ProposalStatus,
): Promise<void> {
  const t = CONFIRMATION_TARGETS[kind];
  await t.saveStatus(tx, target.id, status);
  if (status === "verified") {
    await t.afterVerified?.(tx, target.id);
    await announceVerified(tx, kind, target);
  }
  if (status === "rejected" && target.proposerId) {
    await checkOnHold(tx, target.proposerId);
  }
  if (status !== "proposed") await checkTargetBadges(tx, kind, target);
}

/** Jumlah Usulan Ditolak milik Pengguna ini, semua jenis, sepanjang masa. */
export async function rejectedCount(db: Db | Tx, userId: string): Promise<number> {
  let total = 0;
  for (const t of REJECTED_SOURCES) {
    const [r] = await db
      .select({ n: count() })
      .from(t)
      .where(and(eq(t.proposerId, userId), eq(t.status, "rejected")));
    total += r?.n ?? 0;
  }
  return total;
}

/** Jumlah Foto Jamaah milik Pengguna ini yang dihapus Admin, sepanjang masa. */
export async function removedPhotoCount(db: Db | Tx, userId: string): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(communityPhotos)
    .where(and(eq(communityPhotos.uploaderId, userId), eq(communityPhotos.status, "removed")));
  return r?.n ?? 0;
}

/**
 * Jadikan Ditahan bila Usulan Ditolak (≥3) atau Foto Jamaah yang dihapus Admin (≥2) milik
 * Pengguna ini sudah mencapai batas. Yang terjadi sebelum Admin terakhir memulihkan
 * akunnya tidak dihitung.
 */
export async function checkOnHold(tx: Tx, userId: string): Promise<void> {
  const [account] = await tx
    .select({
      onHold: users.onHold,
      baseRejected: users.rejectedCountAtRestore,
      basePhotos: users.removedPhotoCountAtRestore,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!account || account.onHold) return;
  const overLimit =
    (await rejectedCount(tx, userId)) - account.baseRejected >= REJECTED_HOLD_LIMIT ||
    (await removedPhotoCount(tx, userId)) - account.basePhotos >= REMOVED_PHOTO_HOLD_LIMIT;
  if (!overLimit) return;
  await tx.update(users).set({ onHold: true, holdUpheld: false }).where(eq(users.id, userId));
}

/**
 * Hitung ulang semua Usulan yang sudah punya Konfirmasi, misalnya setelah Admin
 * mengubah ambang, supaya ambang baru langsung berlaku.
 */
export async function reevaluateAll(tx: Tx, threshold: Thresholds): Promise<void> {
  for (const kind of TARGET_KINDS) {
    const ids = (
      await tx
        .selectDistinct({ id: confirmations.targetId })
        .from(confirmations)
        .where(eq(confirmations.targetKind, kind))
    ).map((r) => r.id);
    if (!ids.length) continue;
    for (const target of await CONFIRMATION_TARGETS[kind].load(tx, ids, true)) {
      await evaluate(tx, kind, target, threshold);
    }
  }
}

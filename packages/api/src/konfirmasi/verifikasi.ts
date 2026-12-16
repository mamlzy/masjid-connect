import { communityPhotos, confirmations, settings, users, type Db, type Tx } from "@workspace/db";
import { and, count, eq, inArray } from "drizzle-orm";

import { periksaLencanaTarget } from "../lencana/kontribusi.ts";
import { kabarkanTerverifikasi } from "../notifikasi/terverifikasi.ts";
import {
  JENIS_TARGET,
  SUMBER_DITOLAK,
  TARGET_KONFIRMASI,
  type JenisTarget,
  type StatusUsulan,
} from "./target.ts";

/** Ambang verifikasi (ADR 0005). Default dipakai selama Admin belum mengubahnya. */
export interface Ambang {
  /** Terverifikasi: jumlah Konfirmasi benar minimal sekian ... */
  ambangKonfirmasi: number;
  /** ... dan skor bersih ≥ ambangSkor. Ditolak: skor bersih ≤ −ambangSkor. */
  ambangSkor: number;
}

export const AMBANG_DEFAULT: Ambang = { ambangKonfirmasi: 3, ambangSkor: 3 };

/** Akun dengan Usulan Ditolak sebanyak ini otomatis Ditahan. */
export const BATAS_DITOLAK_DITAHAN = 3;
/** Akun dengan Foto Jamaah dihapus Admin sebanyak ini otomatis Ditahan. */
export const BATAS_FOTO_DIHAPUS_DITAHAN = 2;

export async function bacaAmbang(db: Db | Tx): Promise<Ambang> {
  const [row] = await db
    .select({
      ambangKonfirmasi: settings.confirmationThreshold,
      ambangSkor: settings.scoreThreshold,
    })
    .from(settings);
  return row ?? AMBANG_DEFAULT;
}

export interface HitunganKonfirmasi {
  benar: number;
  tidakSesuai: number;
}

/**
 * Jumlah Konfirmasi per target. Konfirmasi dari akun Ditahan tidak dihitung (isiannya
 * disembunyikan), tetapi tetap disimpan sehingga berlaku lagi bila Admin memulihkannya.
 */
export async function hitungKonfirmasi(
  db: Db | Tx,
  jenis: JenisTarget,
  ids: string[],
): Promise<Map<string, HitunganKonfirmasi>> {
  const hasil = new Map(ids.map((id) => [id, { benar: 0, tidakSesuai: 0 }]));
  if (!ids.length) return hasil;
  const rows = await db
    .select({ id: confirmations.targetId, nilai: confirmations.verdict, n: count() })
    .from(confirmations)
    .innerJoin(users, eq(confirmations.userId, users.id))
    .where(
      and(
        eq(confirmations.targetKind, jenis),
        inArray(confirmations.targetId, ids),
        eq(users.onHold, false),
      ),
    )
    .groupBy(confirmations.targetId, confirmations.verdict);
  for (const r of rows) {
    const h = hasil.get(r.id)!;
    if (r.nilai === "correct") h.benar = r.n;
    else h.tidakSesuai = r.n;
  }
  return hasil;
}

/** Status yang dicapai Usulan dengan hitungan ini, atau null bila belum mencapai ambang. */
export function statusDariHitungan(h: HitunganKonfirmasi, a: Ambang): StatusUsulan | null {
  const skor = h.benar - h.tidakSesuai;
  if (h.benar >= a.ambangKonfirmasi && skor >= a.ambangSkor) return "verified";
  if (skor <= -a.ambangSkor) return "rejected";
  return null;
}

/**
 * Hitung ulang satu Usulan dan pindahkan statusnya bila ambang tercapai. Hanya Usulan
 * yang berpindah; Terverifikasi dan Ditolak bersifat tetap (Admin bisa mengubahnya).
 * Panggil di dalam transaksi, setelah baris target dikunci.
 */
export async function evaluasi(
  tx: Tx,
  jenis: JenisTarget,
  target: { id: string; status: StatusUsulan; pengusulId: string | null },
  ambang?: Ambang,
): Promise<StatusUsulan> {
  if (target.status !== "proposed") return target.status;
  const hitungan = (await hitungKonfirmasi(tx, jenis, [target.id])).get(target.id)!;
  const baru = statusDariHitungan(hitungan, ambang ?? (await bacaAmbang(tx)));
  if (!baru) return target.status;
  await ubahStatus(tx, jenis, target, baru);
  return baru;
}

/**
 * Tetapkan status Usulan beserta efek ikutannya: Pemateri ikut Terverifikasi bersama
 * Kajian-nya, pengusul diberi notifikasi "Usulanmu Terverifikasi", dan pengusul yang
 * Usulannya Ditolak ≥3 kali menjadi Ditahan. Dipakai alur Konfirmasi dan persetujuan Admin.
 */
export async function ubahStatus(
  tx: Tx,
  jenis: JenisTarget,
  target: { id: string; pengusulId: string | null },
  status: StatusUsulan,
): Promise<void> {
  const t = TARGET_KONFIRMASI[jenis];
  await t.simpanStatus(tx, target.id, status);
  if (status === "verified") {
    await t.setelahTerverifikasi?.(tx, target.id);
    await kabarkanTerverifikasi(tx, jenis, target);
  }
  if (status === "rejected" && target.pengusulId) {
    await periksaDitahan(tx, target.pengusulId);
  }
  if (status !== "proposed") await periksaLencanaTarget(tx, jenis, target);
}

/** Jumlah Usulan Ditolak milik Pengguna ini, semua jenis, sepanjang masa. */
export async function jumlahDitolak(db: Db | Tx, penggunaId: string): Promise<number> {
  let jumlah = 0;
  for (const t of SUMBER_DITOLAK) {
    const [r] = await db
      .select({ n: count() })
      .from(t)
      .where(and(eq(t.proposerId, penggunaId), eq(t.status, "rejected")));
    jumlah += r?.n ?? 0;
  }
  return jumlah;
}

/** Jumlah Foto Jamaah milik Pengguna ini yang dihapus Admin, sepanjang masa. */
export async function jumlahFotoDihapus(db: Db | Tx, penggunaId: string): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(communityPhotos)
    .where(and(eq(communityPhotos.uploaderId, penggunaId), eq(communityPhotos.status, "removed")));
  return r?.n ?? 0;
}

/**
 * Jadikan Ditahan bila Usulan Ditolak (≥3) atau Foto Jamaah yang dihapus Admin (≥2) milik
 * Pengguna ini sudah mencapai batas. Yang terjadi sebelum Admin terakhir memulihkan
 * akunnya tidak dihitung.
 */
export async function periksaDitahan(tx: Tx, penggunaId: string): Promise<void> {
  const [akun] = await tx
    .select({
      ditahan: users.onHold,
      ditolakDasar: users.rejectedCountAtRestore,
      fotoDasar: users.removedPhotoCountAtRestore,
    })
    .from(users)
    .where(eq(users.id, penggunaId));
  if (!akun || akun.ditahan) return;
  const melewatiBatas =
    (await jumlahDitolak(tx, penggunaId)) - akun.ditolakDasar >= BATAS_DITOLAK_DITAHAN ||
    (await jumlahFotoDihapus(tx, penggunaId)) - akun.fotoDasar >= BATAS_FOTO_DIHAPUS_DITAHAN;
  if (!melewatiBatas) return;
  await tx.update(users).set({ onHold: true, holdUpheld: false }).where(eq(users.id, penggunaId));
}

/**
 * Hitung ulang semua Usulan yang sudah punya Konfirmasi, misalnya setelah Admin
 * mengubah ambang, supaya ambang baru langsung berlaku.
 */
export async function evaluasiUlangSemua(tx: Tx, ambang: Ambang): Promise<void> {
  for (const jenis of JENIS_TARGET) {
    const ids = (
      await tx
        .selectDistinct({ id: confirmations.targetId })
        .from(confirmations)
        .where(eq(confirmations.targetKind, jenis))
    ).map((r) => r.id);
    if (!ids.length) continue;
    for (const target of await TARGET_KONFIRMASI[jenis].muat(tx, ids, true)) {
      await evaluasi(tx, jenis, target, ambang);
    }
  }
}

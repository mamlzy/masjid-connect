import { fotoJamaah, konfirmasi, pengaturan, pengguna, type Db } from "@workspace/db";
import { and, count, eq, inArray } from "drizzle-orm";

import { periksaLencanaTarget } from "../lencana/kontribusi.ts";
import { kabarkanTerverifikasi } from "../notifikasi/terverifikasi.ts";
import {
  JENIS_TARGET,
  SUMBER_DITOLAK,
  TARGET_KONFIRMASI,
  type JenisTarget,
  type StatusUsulan,
  type Tx,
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
    .select({ ambangKonfirmasi: pengaturan.ambangKonfirmasi, ambangSkor: pengaturan.ambangSkor })
    .from(pengaturan);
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
    .select({ id: konfirmasi.targetId, nilai: konfirmasi.nilai, n: count() })
    .from(konfirmasi)
    .innerJoin(pengguna, eq(konfirmasi.penggunaId, pengguna.id))
    .where(
      and(
        eq(konfirmasi.jenis, jenis),
        inArray(konfirmasi.targetId, ids),
        eq(pengguna.ditahan, false),
      ),
    )
    .groupBy(konfirmasi.targetId, konfirmasi.nilai);
  for (const r of rows) {
    const h = hasil.get(r.id)!;
    if (r.nilai === "benar") h.benar = r.n;
    else h.tidakSesuai = r.n;
  }
  return hasil;
}

/** Status yang dicapai Usulan dengan hitungan ini, atau null bila belum mencapai ambang. */
export function statusDariHitungan(h: HitunganKonfirmasi, a: Ambang): StatusUsulan | null {
  const skor = h.benar - h.tidakSesuai;
  if (h.benar >= a.ambangKonfirmasi && skor >= a.ambangSkor) return "terverifikasi";
  if (skor <= -a.ambangSkor) return "ditolak";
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
  if (target.status !== "usulan") return target.status;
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
  if (status === "terverifikasi") {
    await t.setelahTerverifikasi?.(tx, target.id);
    await kabarkanTerverifikasi(tx, jenis, target);
  }
  if (status === "ditolak" && target.pengusulId) {
    await periksaDitahan(tx, target.pengusulId);
  }
  if (status !== "usulan") await periksaLencanaTarget(tx, jenis, target);
}

/** Jumlah Usulan Ditolak milik Pengguna ini, semua jenis, sepanjang masa. */
export async function jumlahDitolak(db: Db | Tx, penggunaId: string): Promise<number> {
  let jumlah = 0;
  for (const t of SUMBER_DITOLAK) {
    const [r] = await db
      .select({ n: count() })
      .from(t)
      .where(and(eq(t.pengusulId, penggunaId), eq(t.status, "ditolak")));
    jumlah += r?.n ?? 0;
  }
  return jumlah;
}

/** Jumlah Foto Jamaah milik Pengguna ini yang dihapus Admin, sepanjang masa. */
export async function jumlahFotoDihapus(db: Db | Tx, penggunaId: string): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(fotoJamaah)
    .where(and(eq(fotoJamaah.pengunggahId, penggunaId), eq(fotoJamaah.status, "dihapus")));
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
      ditahan: pengguna.ditahan,
      ditolakDasar: pengguna.ditolakSaatDipulihkan,
      fotoDasar: pengguna.fotoDihapusSaatDipulihkan,
    })
    .from(pengguna)
    .where(eq(pengguna.id, penggunaId));
  if (!akun || akun.ditahan) return;
  const melewatiBatas =
    (await jumlahDitolak(tx, penggunaId)) - akun.ditolakDasar >= BATAS_DITOLAK_DITAHAN ||
    (await jumlahFotoDihapus(tx, penggunaId)) - akun.fotoDasar >= BATAS_FOTO_DIHAPUS_DITAHAN;
  if (!melewatiBatas) return;
  await tx
    .update(pengguna)
    .set({ ditahan: true, ditahanDipertahankan: false })
    .where(eq(pengguna.id, penggunaId));
}

/**
 * Hitung ulang semua Usulan yang sudah punya Konfirmasi, misalnya setelah Admin
 * mengubah ambang, supaya ambang baru langsung berlaku.
 */
export async function evaluasiUlangSemua(tx: Tx, ambang: Ambang): Promise<void> {
  for (const jenis of JENIS_TARGET) {
    const ids = (
      await tx
        .selectDistinct({ id: konfirmasi.targetId })
        .from(konfirmasi)
        .where(eq(konfirmasi.jenis, jenis))
    ).map((r) => r.id);
    if (!ids.length) continue;
    for (const target of await TARGET_KONFIRMASI[jenis].muat(tx, ids, true)) {
      await evaluasi(tx, jenis, target, ambang);
    }
  }
}

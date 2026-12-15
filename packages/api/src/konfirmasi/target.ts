import {
  kajian,
  kajianPemateri,
  pemateri,
  perubahan,
  tempat,
  usulanEdit,
  type Db,
  type Tx,
} from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

import { kabarkanKajianBaru } from "../notifikasi/kajian-baru.ts";
import { kabarkanPerubahan } from "../perubahan/kabar.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, TEMPAT_TAMPIL, PERUBAHAN_TAMPIL } from "../tampil.ts";
import { USULAN_EDIT_TAMPIL } from "../usulan-edit/tampil.ts";
import { terapkanUsulanEdit } from "../usulan-edit/terapkan.ts";

export type StatusUsulan = "usulan" | "terverifikasi" | "ditolak";

export interface BarisTarget {
  id: string;
  status: StatusUsulan;
  pengusulId: string | null;
}

/**
 * Satu jenis data yang bisa diberi Konfirmasi. Tiket yang menambah jenis Usulan
 * (Usulan Edit, dst.) cukup menambah satu entri di `TARGET_KONFIRMASI`.
 */
export interface TargetKonfirmasi {
  /**
   * Baris yang tampil ke publik di antara `ids`. Dengan `kunci`, baris dikunci
   * (FOR UPDATE) sampai transaksi selesai, supaya hitungan Konfirmasi tidak balapan.
   */
  muat(db: Db | Tx, ids: string[], kunci?: boolean): Promise<BarisTarget[]>;
  /** Simpan status baru. Efek ikutan (Pemateri, Ditahan) diurus `ubahStatus`. */
  simpanStatus(tx: Tx, id: string, status: StatusUsulan): Promise<void>;
  /** Efek ikutan khusus jenis ini saat menjadi Terverifikasi. */
  setelahTerverifikasi?(tx: Tx, id: string): Promise<void>;
}

const kolom = <T extends typeof kajian | typeof tempat | typeof perubahan | typeof usulanEdit>(
  t: T,
) => ({
  id: t.id,
  status: t.status,
  pengusulId: t.pengusulId,
});

const statusUsulan = (rows: { id: string; status: string; pengusulId: string | null }[]) =>
  rows.map((r) => ({ ...r, status: r.status as StatusUsulan }));

/** Jenis yang sudah bisa dikonfirmasi. "pemateri" ada di enum DB, belum di sini. */
export const JENIS_TARGET = ["kajian", "tempat", "perubahan", "usulan_edit"] as const;
export type JenisTarget = (typeof JENIS_TARGET)[number];

export const TARGET_KONFIRMASI: Record<JenisTarget, TargetKonfirmasi> = {
  kajian: {
    async muat(db, ids, kunci) {
      const q = db
        .select(kolom(kajian))
        .from(kajian)
        .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
        .where(and(inArray(kajian.id, ids), KAJIAN_DAN_TEMPAT_TAMPIL));
      return statusUsulan(kunci ? await q.for("update", { of: kajian }) : await q);
    },
    async simpanStatus(tx, id, status) {
      await tx.update(kajian).set({ status }).where(eq(kajian.id, id));
    },
    /**
     * Pemateri menjadi Terverifikasi begitu salah satu Kajian-nya Terverifikasi, dan
     * pengikut Pemateri-nya baru diberi kabar "Kajian baru" sekarang (bukan saat Usulan).
     */
    async setelahTerverifikasi(tx, id) {
      await tx
        .update(pemateri)
        .set({ status: "terverifikasi" })
        .where(
          and(
            eq(pemateri.status, "usulan"),
            inArray(
              pemateri.id,
              tx
                .select({ id: kajianPemateri.pemateriId })
                .from(kajianPemateri)
                .where(eq(kajianPemateri.kajianId, id)),
            ),
          ),
        );
      await kabarkanKajianBaru(tx, id);
    },
  },
  tempat: {
    async muat(db, ids, kunci) {
      const q = db
        .select(kolom(tempat))
        .from(tempat)
        .where(and(inArray(tempat.id, ids), TEMPAT_TAMPIL));
      return statusUsulan(kunci ? await q.for("update") : await q);
    },
    async simpanStatus(tx, id, status) {
      await tx.update(tempat).set({ status }).where(eq(tempat.id, id));
    },
  },
  perubahan: {
    async muat(db, ids, kunci) {
      const q = db
        .select(kolom(perubahan))
        .from(perubahan)
        .innerJoin(kajian, eq(perubahan.kajianId, kajian.id))
        .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
        .where(and(inArray(perubahan.id, ids), PERUBAHAN_TAMPIL, KAJIAN_DAN_TEMPAT_TAMPIL));
      return statusUsulan(kunci ? await q.for("update", { of: perubahan }) : await q);
    },
    async simpanStatus(tx, id, status) {
      await tx.update(perubahan).set({ status }).where(eq(perubahan.id, id));
    },
    /** Titik kait push #22: Perubahan Terverifikasi (lewat Konfirmasi atau Admin). */
    async setelahTerverifikasi(tx, id) {
      await kabarkanPerubahan(tx, { jenis: "terverifikasi", perubahanId: id });
    },
  },
  usulan_edit: {
    async muat(db, ids, kunci) {
      const q = db
        .select(kolom(usulanEdit))
        .from(usulanEdit)
        .where(and(inArray(usulanEdit.id, ids), USULAN_EDIT_TAMPIL));
      return statusUsulan(kunci ? await q.for("update") : await q);
    },
    async simpanStatus(tx, id, status) {
      await tx.update(usulanEdit).set({ status }).where(eq(usulanEdit.id, id));
    },
    /** Data lama berlaku sampai di sini: perubahan diterapkan ke Kajian atau Tempat-nya. */
    async setelahTerverifikasi(tx, id) {
      await terapkanUsulanEdit(tx, id);
    },
  },
};

/** Tabel berisi Usulan (punya `status` dan `pengusulId`). */
export type SumberUsulan =
  | typeof kajian
  | typeof tempat
  | typeof perubahan
  | typeof pemateri
  | typeof usulanEdit;

/**
 * Tabel Usulan yang bisa Ditolak, untuk aturan Ditahan (≥3 Usulan Ditolak) dan riwayat
 * pengusul di antrean Admin.
 */
export const SUMBER_DITOLAK: SumberUsulan[] = [kajian, tempat, perubahan, pemateri, usulanEdit];

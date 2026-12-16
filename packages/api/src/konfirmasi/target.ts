import {
  lectures,
  lectureSpeakers,
  speakers,
  exceptions,
  places,
  editProposals,
  type Db,
  type Tx,
} from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

import { kabarkanKajianBaru } from "../notifikasi/kajian-baru.ts";
import { kabarkanPerubahan } from "../perubahan/kabar.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, TEMPAT_TAMPIL, PERUBAHAN_TAMPIL } from "../tampil.ts";
import { USULAN_EDIT_TAMPIL } from "../usulan-edit/tampil.ts";
import { terapkanUsulanEdit } from "../usulan-edit/terapkan.ts";

export type StatusUsulan = "proposed" | "verified" | "rejected";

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

const kolom = <
  T extends typeof lectures | typeof places | typeof exceptions | typeof editProposals,
>(
  t: T,
) => ({
  id: t.id,
  status: t.status,
  pengusulId: t.proposerId,
});

const statusUsulan = (rows: { id: string; status: string; pengusulId: string | null }[]) =>
  rows.map((r) => ({ ...r, status: r.status as StatusUsulan }));

/** Jenis yang sudah bisa dikonfirmasi. "speaker" ada di enum DB, belum di sini. */
export const JENIS_TARGET = ["lecture", "place", "exception", "edit_proposal"] as const;
export type JenisTarget = (typeof JENIS_TARGET)[number];

export const TARGET_KONFIRMASI: Record<JenisTarget, TargetKonfirmasi> = {
  lecture: {
    async muat(db, ids, kunci) {
      const q = db
        .select(kolom(lectures))
        .from(lectures)
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(inArray(lectures.id, ids), KAJIAN_DAN_TEMPAT_TAMPIL));
      return statusUsulan(kunci ? await q.for("update", { of: lectures }) : await q);
    },
    async simpanStatus(tx, id, status) {
      await tx.update(lectures).set({ status }).where(eq(lectures.id, id));
    },
    /**
     * Pemateri menjadi Terverifikasi begitu salah satu Kajian-nya Terverifikasi, dan
     * pengikut Pemateri-nya baru diberi kabar "Kajian baru" sekarang (bukan saat Usulan).
     */
    async setelahTerverifikasi(tx, id) {
      await tx
        .update(speakers)
        .set({ status: "verified" })
        .where(
          and(
            eq(speakers.status, "proposed"),
            inArray(
              speakers.id,
              tx
                .select({ id: lectureSpeakers.speakerId })
                .from(lectureSpeakers)
                .where(eq(lectureSpeakers.lectureId, id)),
            ),
          ),
        );
      await kabarkanKajianBaru(tx, id);
    },
  },
  place: {
    async muat(db, ids, kunci) {
      const q = db
        .select(kolom(places))
        .from(places)
        .where(and(inArray(places.id, ids), TEMPAT_TAMPIL));
      return statusUsulan(kunci ? await q.for("update") : await q);
    },
    async simpanStatus(tx, id, status) {
      await tx.update(places).set({ status }).where(eq(places.id, id));
    },
  },
  exception: {
    async muat(db, ids, kunci) {
      const q = db
        .select(kolom(exceptions))
        .from(exceptions)
        .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(inArray(exceptions.id, ids), PERUBAHAN_TAMPIL, KAJIAN_DAN_TEMPAT_TAMPIL));
      return statusUsulan(kunci ? await q.for("update", { of: exceptions }) : await q);
    },
    async simpanStatus(tx, id, status) {
      await tx.update(exceptions).set({ status }).where(eq(exceptions.id, id));
    },
    /** Titik kait push #22: Perubahan Terverifikasi (lewat Konfirmasi atau Admin). */
    async setelahTerverifikasi(tx, id) {
      await kabarkanPerubahan(tx, { jenis: "verified", perubahanId: id });
    },
  },
  edit_proposal: {
    async muat(db, ids, kunci) {
      const q = db
        .select(kolom(editProposals))
        .from(editProposals)
        .where(and(inArray(editProposals.id, ids), USULAN_EDIT_TAMPIL));
      return statusUsulan(kunci ? await q.for("update") : await q);
    },
    async simpanStatus(tx, id, status) {
      await tx.update(editProposals).set({ status }).where(eq(editProposals.id, id));
    },
    /** Data lama berlaku sampai di sini: perubahan diterapkan ke Kajian atau Tempat-nya. */
    async setelahTerverifikasi(tx, id) {
      await terapkanUsulanEdit(tx, id);
    },
  },
};

/** Tabel berisi Usulan (punya `status` dan `pengusulId`). */
export type SumberUsulan =
  | typeof lectures
  | typeof places
  | typeof exceptions
  | typeof speakers
  | typeof editProposals;

/**
 * Tabel Usulan yang bisa Ditolak, untuk aturan Ditahan (≥3 Usulan Ditolak) dan riwayat
 * pengusul di antrean Admin.
 */
export const SUMBER_DITOLAK: SumberUsulan[] = [
  lectures,
  places,
  exceptions,
  speakers,
  editProposals,
];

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

import { applyEditProposal } from "../edit-proposal/apply.ts";
import { VISIBLE_EDIT_PROPOSAL } from "../edit-proposal/visibility.ts";
import { announceException } from "../exception/announce.ts";
import { announceNewLecture } from "../notifications/new-lecture.ts";
import { VISIBLE_LECTURE_AND_PLACE, VISIBLE_PLACE, VISIBLE_EXCEPTION } from "../visibility.ts";

export type ProposalStatus = "proposed" | "verified" | "rejected";

export interface TargetRow {
  id: string;
  status: ProposalStatus;
  proposerId: string | null;
}

/**
 * Satu jenis data yang bisa diberi Konfirmasi. Tiket yang menambah jenis Usulan
 * (Usulan Edit, dst.) cukup menambah satu entri di `TARGET_KONFIRMASI`.
 */
export interface ConfirmationTarget {
  /**
   * Baris yang tampil ke publik di antara `ids`. Dengan `kunci`, baris dikunci
   * (FOR UPDATE) sampai transaksi selesai, supaya hitungan Konfirmasi tidak balapan.
   */
  load(db: Db | Tx, ids: string[], key?: boolean): Promise<TargetRow[]>;
  /** Simpan status baru. Efek ikutan (Pemateri, Ditahan) diurus `ubahStatus`. */
  saveStatus(tx: Tx, id: string, status: ProposalStatus): Promise<void>;
  /** Efek ikutan khusus jenis ini saat menjadi Terverifikasi. */
  afterVerified?(tx: Tx, id: string): Promise<void>;
}

const column = <
  T extends typeof lectures | typeof places | typeof exceptions | typeof editProposals,
>(
  t: T,
) => ({
  id: t.id,
  status: t.status,
  proposerId: t.proposerId,
});

const proposalStatus = (rows: { id: string; status: string; proposerId: string | null }[]) =>
  rows.map((r) => ({ ...r, status: r.status as ProposalStatus }));

/** Jenis yang sudah bisa dikonfirmasi. "speaker" ada di enum DB, belum di sini. */
export const TARGET_KINDS = ["lecture", "place", "exception", "edit_proposal"] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];

export const CONFIRMATION_TARGETS: Record<TargetKind, ConfirmationTarget> = {
  lecture: {
    async load(db, ids, key) {
      const q = db
        .select(column(lectures))
        .from(lectures)
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(inArray(lectures.id, ids), VISIBLE_LECTURE_AND_PLACE));
      return proposalStatus(key ? await q.for("update", { of: lectures }) : await q);
    },
    async saveStatus(tx, id, status) {
      await tx.update(lectures).set({ status }).where(eq(lectures.id, id));
    },
    /**
     * Pemateri menjadi Terverifikasi begitu salah satu Kajian-nya Terverifikasi, dan
     * pengikut Pemateri-nya baru diberi kabar "Kajian baru" sekarang (bukan saat Usulan).
     */
    async afterVerified(tx, id) {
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
      await announceNewLecture(tx, id);
    },
  },
  place: {
    async load(db, ids, key) {
      const q = db
        .select(column(places))
        .from(places)
        .where(and(inArray(places.id, ids), VISIBLE_PLACE));
      return proposalStatus(key ? await q.for("update") : await q);
    },
    async saveStatus(tx, id, status) {
      await tx.update(places).set({ status }).where(eq(places.id, id));
    },
  },
  exception: {
    async load(db, ids, key) {
      const q = db
        .select(column(exceptions))
        .from(exceptions)
        .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(inArray(exceptions.id, ids), VISIBLE_EXCEPTION, VISIBLE_LECTURE_AND_PLACE));
      return proposalStatus(key ? await q.for("update", { of: exceptions }) : await q);
    },
    async saveStatus(tx, id, status) {
      await tx.update(exceptions).set({ status }).where(eq(exceptions.id, id));
    },
    /** Titik kait push #22: Perubahan Terverifikasi (lewat Konfirmasi atau Admin). */
    async afterVerified(tx, id) {
      await announceException(tx, { kind: "verified", exceptionId: id });
    },
  },
  edit_proposal: {
    async load(db, ids, key) {
      const q = db
        .select(column(editProposals))
        .from(editProposals)
        .where(and(inArray(editProposals.id, ids), VISIBLE_EDIT_PROPOSAL));
      return proposalStatus(key ? await q.for("update") : await q);
    },
    async saveStatus(tx, id, status) {
      await tx.update(editProposals).set({ status }).where(eq(editProposals.id, id));
    },
    /** Data lama berlaku sampai di sini: perubahan diterapkan ke Kajian atau Tempat-nya. */
    async afterVerified(tx, id) {
      await applyEditProposal(tx, id);
    },
  },
};

/** Tabel berisi Usulan (punya `status` dan `pengusulId`). */
export type ProposalSource =
  | typeof lectures
  | typeof places
  | typeof exceptions
  | typeof speakers
  | typeof editProposals;

/**
 * Tabel Usulan yang bisa Ditolak, untuk aturan Ditahan (≥3 Usulan Ditolak) dan riwayat
 * pengusul di antrean Admin.
 */
export const REJECTED_SOURCES: ProposalSource[] = [
  lectures,
  places,
  exceptions,
  speakers,
  editProposals,
];

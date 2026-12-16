import {
  lectures,
  lectureSpeakers,
  CORRECTABLE_FIELDS,
  speakers,
  places,
  editProposals,
  type CorrectableField,
  type LectureChanges,
  type PlaceChanges,
  type Tx,
} from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

import { zonaWaktuDariKoordinat } from "../zona-waktu.ts";

/**
 * Terapkan Usulan Edit yang baru Terverifikasi (lewat Konfirmasi atau Admin) ke Kajian
 * atau Tempat-nya. Kajian yang sudah Ditolak/Berhenti tidak diubah lagi.
 */
export async function terapkanUsulanEdit(tx: Tx, id: string): Promise<void> {
  const [row] = await tx.select().from(editProposals).where(eq(editProposals.id, id));
  if (!row) return;
  if (row.lectureId) await terapkanKeKajian(tx, row.lectureId, row.changes as LectureChanges);
  if (row.placeId) await terapkanKeTempat(tx, row.placeId, row.changes as PlaceChanges);
}

async function terapkanKeKajian(tx: Tx, kajianId: string, nilai: LectureChanges) {
  const [k] = await tx
    .select({ status: lectures.status })
    .from(lectures)
    .where(eq(lectures.id, kajianId))
    .for("update");
  if (!k || (k.status !== "proposed" && k.status !== "verified")) return;

  if (nilai.discontinue) {
    await tx.update(lectures).set({ status: "discontinued" }).where(eq(lectures.id, kajianId));
    return;
  }
  const { speakerIds: daftarPemateri, ...kolom } = nilai;
  const set: Partial<typeof lectures.$inferInsert> = { ...kolom };
  if (kolom.pattern) set.kind = kolom.pattern.kind === "one_off" ? "one_off" : "recurring";
  if (Object.keys(set).length) await tx.update(lectures).set(set).where(eq(lectures.id, kajianId));

  if (daftarPemateri) {
    // Pemateri yang sudah digabung Admin sejak usulan dibuat diganti tujuannya.
    const tujuan = new Map(
      (daftarPemateri.length
        ? await tx
            .select({ id: speakers.id, digabungKe: speakers.mergedIntoId })
            .from(speakers)
            .where(inArray(speakers.id, daftarPemateri))
        : []
      ).map((p) => [p.id, p.digabungKe ?? p.id]),
    );
    const ids = [...new Set(daftarPemateri.flatMap((id) => tujuan.get(id) ?? []))];
    await tx.delete(lectureSpeakers).where(eq(lectureSpeakers.lectureId, kajianId));
    if (ids.length) {
      await tx.insert(lectureSpeakers).values(
        ids.map((pemateriId, urutan) => ({
          lectureId: kajianId,
          speakerId: pemateriId,
          position: urutan,
        })),
      );
    }
    // Pemateri menjadi Terverifikasi begitu salah satu Kajian-nya Terverifikasi.
    if (k.status === "verified" && ids.length) {
      await tx
        .update(speakers)
        .set({ status: "verified" })
        .where(and(eq(speakers.status, "proposed"), inArray(speakers.id, ids)));
    }
  }
}

async function terapkanKeTempat(tx: Tx, tempatId: string, nilai: PlaceChanges) {
  const [t] = await tx
    .select({ status: places.status, kolomDikoreksi: places.correctedFields })
    .from(places)
    .where(eq(places.id, tempatId))
    .for("update");
  if (!t || t.status === "rejected") return;

  const { location: lokasi, ...kolom } = nilai;
  const set: Partial<typeof places.$inferInsert> = { ...kolom };
  if (lokasi) {
    set.location = { x: lokasi.lng, y: lokasi.lat };
    const zona = zonaWaktuDariKoordinat(lokasi.lat, lokasi.lng);
    if (zona) set.timeZone = zona;
  }
  // Kolom yang dikoreksi Pengguna tidak ditimpa impor OSM berikutnya.
  const dikoreksi = CORRECTABLE_FIELDS.filter((k: CorrectableField) => k in nilai);
  set.correctedFields = [...new Set([...t.kolomDikoreksi, ...dikoreksi])];
  await tx.update(places).set(set).where(eq(places.id, tempatId));
}

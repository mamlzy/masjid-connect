import {
  speakerFollows,
  lectures,
  lectureSpeakers,
  speakers,
  places,
  type Tx,
} from "@workspace/db";
import { and, asc, eq } from "drizzle-orm";

import { namaPemateri, teksJadwal } from "../bagikan/teks.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PEMATERI_TAMPIL } from "../tampil.ts";
import { antrekan } from "./antrean.ts";

/**
 * Antrekan "Kajian baru" untuk pengikut Pemateri tetap Kajian ini (bukan pengikut
 * Tempat), kecuali pengusulnya. Dipanggil saat Kajian menjadi Terverifikasi (lewat
 * Konfirmasi atau Admin), di dalam transaksi `ubahStatus`; Usulan belum dikabarkan.
 */
export async function kabarkanKajianBaru(tx: Tx, kajianId: string): Promise<void> {
  const [k] = await tx
    .select({
      judul: lectures.title,
      pola: lectures.pattern,
      waktu: lectures.timing,
      pengusulId: lectures.proposerId,
      tempat: places.name,
      zona: places.timeZone,
    })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(eq(lectures.id, kajianId), KAJIAN_DAN_TEMPAT_TAMPIL));
  if (!k) return;

  // Per pengikut: Pemateri pertama (urutan Kajian) yang dia ikuti.
  const baris = await tx
    .select({ penggunaId: speakerFollows.userId, pemateri: speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .innerJoin(speakerFollows, eq(speakerFollows.speakerId, speakers.id))
    .where(and(eq(lectureSpeakers.lectureId, kajianId), PEMATERI_TAMPIL))
    .orderBy(asc(lectureSpeakers.position));
  const diikuti = new Map<string, string>();
  for (const b of baris) {
    if (b.penggunaId === k.pengusulId || diikuti.has(b.penggunaId)) continue;
    diikuti.set(b.penggunaId, namaPemateri(b.pemateri));
  }

  const isi = `${k.judul} · ${teksJadwal(k.pola, k.waktu, k.zona)} · ${k.tempat}`;
  await antrekan(
    tx,
    [...diikuti].map(([penggunaId, nama]) => ({
      penggunaId,
      jenis: "new_lecture" as const,
      kunci: `kajian_baru:${kajianId}`,
      judul: `Kajian baru: ${nama}`,
      isi,
      url: `/kajian/${kajianId}`,
    })),
  );
}

import { lectures, lectureSpeakers, speakers, exceptions, places, type Tx } from "@workspace/db";
import { EXCEPTION_KIND_LABEL } from "@workspace/db/label";
import { hitungSesi, waktuLokalKeInstan } from "@workspace/jadwal";
import { and, eq, inArray } from "drizzle-orm";

import { formatTanggalPanjang, namaPemateri } from "../bagikan/teks.ts";
import { antrekan } from "../notifikasi/antrean.ts";
import { pengikutDari } from "../notifikasi/pengikut.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PEMATERI_TAMPIL, PERUBAHAN_TAMPIL, latLng } from "../tampil.ts";

/**
 * Peristiwa Perubahan yang perlu dikabarkan ke pengikut Kajian/Pemateri/Tempat-nya.
 * - `dicatat`: Pengguna baru mencatat Perubahan (langsung tampil sebagai info jamaah).
 * - `terverifikasi`: Perubahan menjadi Terverifikasi (lewat Konfirmasi atau Admin).
 */
export type PeristiwaPerubahan = { jenis: "dicatat" | "verified"; perubahanId: string };

/**
 * Antrekan notifikasi Perubahan untuk pengikut Tempat, Pemateri tetap Kajian, dan Pemateri
 * pengganti; pencatatnya sendiri tidak. Dipanggil di dalam transaksi yang menyimpan
 * Perubahan; penjadwal mengirimnya setelah commit. Satu Perubahan dikabarkan sekali saja,
 * jadi saat menjadi Terverifikasi hanya yang belum menerimanya yang dikabari.
 */
export async function kabarkanPerubahan(tx: Tx, peristiwa: PeristiwaPerubahan): Promise<void> {
  const [baris] = await tx
    .select({
      perubahan: exceptions,
      kajian: { judul: lectures.title, pola: lectures.pattern, waktu: lectures.timing },
      tempat: { id: places.id, nama: places.name, lokasi: places.location, zona: places.timeZone },
    })
    .from(exceptions)
    .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(
      and(eq(exceptions.id, peristiwa.perubahanId), PERUBAHAN_TAMPIL, KAJIAN_DAN_TEMPAT_TAMPIL),
    );
  if (!baris) return;
  const { perubahan: p, kajian: k, tempat: t } = baris;

  const [sesi] = hitungSesi({
    kajian: { pola: k.pola, waktu: k.waktu, pemateri: [] },
    tempat: { ...latLng(t.lokasi), zonaWaktu: t.zona },
    rentang: { dari: p.occurrenceDate, sampai: p.occurrenceDate },
  });
  if (!sesi) return;
  const jamSemula = `${sesi.perkiraan ? "~" : ""}${sesi.jamMulai} ${t.zona}`;

  const tetap = (
    await tx
      .select({ id: lectureSpeakers.speakerId })
      .from(lectureSpeakers)
      .where(eq(lectureSpeakers.lectureId, p.lectureId))
  ).map((r) => r.id);
  const pengganti = p.speakerIds?.length
    ? await tx
        .select()
        .from(speakers)
        .where(and(inArray(speakers.id, p.speakerIds), PEMATERI_TAMPIL))
    : [];

  const awal = `Sesi ${formatTanggalPanjang(p.occurrenceDate)}`;
  let isi: string;
  let berlakuSampai = sesi.mulai;
  switch (p.kind) {
    case "cancelled":
      isi = `${awal} (${jamSemula}) di ${t.nama} libur.`;
      break;
    case "speaker_changed": {
      const nama = (p.speakerIds ?? []).flatMap((id) => {
        const x = pengganti.find((q) => q.id === id);
        return x ? [namaPemateri(x)] : [];
      });
      isi = `${awal} (${jamSemula}) di ${t.nama} diisi ${nama.join(", ")}.`;
      break;
    }
    case "time_changed": {
      isi = `${awal} di ${t.nama} pindah ke ${p.time} ${t.zona} (semula ${jamSemula}).`;
      const baru = waktuLokalKeInstan(p.occurrenceDate, p.time!, t.zona);
      if (baru > berlakuSampai) berlakuSampai = baru;
      break;
    }
  }
  if (p.status === "proposed") isi += " Info jamaah, belum terverifikasi.";

  const penerima = await pengikutDari(tx, {
    tempat: [t.id],
    pemateri: [...tetap, ...pengganti.map((q) => q.id)],
  });
  await antrekan(
    tx,
    penerima
      .filter((id) => id !== p.proposerId)
      .map((penggunaId) => ({
        penggunaId,
        jenis: "exception" as const,
        kunci: `perubahan:${p.id}`,
        judul: `${EXCEPTION_KIND_LABEL[p.kind]}: ${k.judul}`,
        isi,
        url: `/kajian/${p.lectureId}`,
        berlakuSampai,
      })),
  );
}

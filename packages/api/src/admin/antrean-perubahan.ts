import { lectures, speakers, exceptions, places } from "@workspace/db";
import { EXCEPTION_KIND_LABEL } from "@workspace/db/label";
import { hitungSesi } from "@workspace/jadwal";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { formatTanggalPanjang, namaPemateri, teksJadwal } from "../bagikan/teks.ts";
import { hitungKonfirmasi, ubahStatus } from "../konfirmasi/verifikasi.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PERUBAHAN_TAMPIL, latLng } from "../tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

/** Usulan Perubahan yang tampil ke publik: bukan milik akun Ditahan, Kajian dan Tempat-nya tampil. */
const MENUNGGU = and(eq(exceptions.status, "proposed"), PERUBAHAN_TAMPIL, KAJIAN_DAN_TEMPAT_TAMPIL);

export const antreanPerubahan: JenisAntrean = {
  label: "Perubahan",

  async hitung(db) {
    const [r] = await db
      .select({ n: count() })
      .from(exceptions)
      .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select({
        perubahan: exceptions,
        kajian: { judul: lectures.title, pola: lectures.pattern, waktu: lectures.timing },
        tempat: { nama: places.name, lokasi: places.location, zona: places.timeZone },
      })
      .from(exceptions)
      .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(MENUNGGU)
      .orderBy(asc(exceptions.createdAt), asc(exceptions.id))
      .limit(batas);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.perubahan.id);

    // Pemateri pengganti, termasuk yang baru diusulkan bersama Perubahan ini.
    const idPemateri = [...new Set(rows.flatMap((r) => r.perubahan.speakerIds ?? []))];
    const daftarPemateri = new Map(
      (idPemateri.length
        ? await db.select().from(speakers).where(inArray(speakers.id, idPemateri))
        : []
      ).map((p) => [p.id, namaPemateri(p) + (p.status === "proposed" ? " (baru)" : "")]),
    );

    const konfirmasi = await hitungKonfirmasi(db, "exception", ids);
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.perubahan.proposerId),
    );

    return rows.map(({ perubahan: p, kajian: k, tempat: t }) => {
      const [sesi] = hitungSesi({
        kajian: { pola: k.pola, waktu: k.waktu, pemateri: [] },
        tempat: { ...latLng(t.lokasi), zonaWaktu: t.zona },
        rentang: { dari: p.occurrenceDate, sampai: p.occurrenceDate },
      });
      const jamSemula = sesi ? `${sesi.perkiraan ? "~" : ""}${sesi.jamMulai} ${t.zona}` : null;
      const isi =
        p.kind === "speaker_changed"
          ? `Ganti Pemateri: ${(p.speakerIds ?? []).map((id) => daftarPemateri.get(id) ?? "?").join(", ")}`
          : p.kind === "time_changed"
            ? `Ganti jam: ${p.time} ${t.zona}`
            : "Libur";
      return {
        id: p.id,
        judul: `${EXCEPTION_KIND_LABEL[p.kind]} · ${k.judul}`,
        subjudul: t.nama,
        rincian: [
          { label: "Perubahan", nilai: isi },
          {
            label: "Sesi",
            nilai: formatTanggalPanjang(p.occurrenceDate) + (jamSemula ? ` · ${jamSemula}` : ""),
          },
          { label: "Jadwal biasa", nilai: teksJadwal(k.pola, k.waktu, t.zona) },
        ],
        tautan: { label: "Lihat Kajian", href: `/kajian/${p.lectureId}` },
        pengusul: (p.proposerId && pengusul.get(p.proposerId)) || null,
        konfirmasi: konfirmasi.get(p.id)!,
        dibuatPada: p.createdAt.toISOString(),
      };
    });
  },

  /** Lewat `ubahStatus`: Ditolak dihitung untuk Ditahan, Terverifikasi dikabarkan (#22). */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, exceptions, id);
    await ubahStatus(tx, "exception", target, keputusan === "setujui" ? "verified" : "rejected");
  },
};

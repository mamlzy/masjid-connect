import { lectures, lectureSpeakers, speakers, places } from "@workspace/db";
import { AUDIENCE_LABEL } from "@workspace/db/label";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { namaPemateri, teksJadwal } from "../bagikan/teks.ts";
import { ubahStatus, hitungKonfirmasi } from "../konfirmasi/verifikasi.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL } from "../tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

/** Usulan Kajian yang tampil ke publik (bukan milik akun Ditahan, Tempat-nya tampil). */
const MENUNGGU = and(eq(lectures.status, "proposed"), KAJIAN_DAN_TEMPAT_TAMPIL);

export const antreanKajian: JenisAntrean = {
  label: "Kajian",

  async hitung(db) {
    const [r] = await db
      .select({ n: count() })
      .from(lectures)
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select({ kajian: lectures, tempat: { nama: places.name, zonaWaktu: places.timeZone } })
      .from(lectures)
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(MENUNGGU)
      .orderBy(asc(lectures.createdAt), asc(lectures.id))
      .limit(batas);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.kajian.id);

    const relasi = await db
      .select({ kajianId: lectureSpeakers.lectureId, pemateri: speakers })
      .from(lectureSpeakers)
      .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
      .where(inArray(lectureSpeakers.lectureId, ids))
      .orderBy(asc(lectureSpeakers.position));
    const pemateriKajian = new Map<string, string[]>();
    for (const r of relasi) {
      const nama = namaPemateri(r.pemateri) + (r.pemateri.status === "proposed" ? " (baru)" : "");
      pemateriKajian.set(r.kajianId, [...(pemateriKajian.get(r.kajianId) ?? []), nama]);
    }

    const konfirmasi = await hitungKonfirmasi(db, "lecture", ids);
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.kajian.proposerId),
    );

    return rows.map(({ kajian: k, tempat: t }) => {
      const daftarPemateri = pemateriKajian.get(k.id);
      const rincian = [
        { label: "Jadwal", nilai: teksJadwal(k.pattern, k.timing, t.zonaWaktu) },
        ...(daftarPemateri ? [{ label: "Pemateri", nilai: daftarPemateri.join(", ") }] : []),
        ...(k.topic ? [{ label: "Tema", nilai: k.topic }] : []),
        { label: "Audiens", nilai: AUDIENCE_LABEL[k.audience] },
        ...(k.livestreamUrl ? [{ label: "Link live", nilai: k.livestreamUrl }] : []),
        ...(k.notes ? [{ label: "Catatan", nilai: k.notes }] : []),
      ];
      return {
        id: k.id,
        judul: k.title,
        subjudul: t.nama,
        rincian,
        tautan: { label: "Lihat Kajian", href: `/kajian/${k.id}` },
        pengusul: (k.proposerId && pengusul.get(k.proposerId)) || null,
        konfirmasi: konfirmasi.get(k.id)!,
        dibuatPada: k.createdAt.toISOString(),
      };
    });
  },

  /** Lewat `ubahStatus`, jadi Pemateri baru ikut Terverifikasi dan Ditolak dihitung untuk Ditahan. */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, lectures, id);
    await ubahStatus(tx, "lecture", target, keputusan === "setujui" ? "verified" : "rejected");
  },
};

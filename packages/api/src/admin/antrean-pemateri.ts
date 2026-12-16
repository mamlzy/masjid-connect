import { lectures, lectureSpeakers, speakers, places } from "@workspace/db";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { periksaDitahan } from "../konfirmasi/verifikasi.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PEMATERI_TAMPIL } from "../tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

/**
 * Usulan Pemateri yang belum digabung dan bukan milik akun Ditahan. Pemateri tidak
 * dikonfirmasi langsung: ia ikut Terverifikasi bersama Kajian-nya, atau lewat Admin.
 */
const MENUNGGU = and(eq(speakers.status, "proposed"), PEMATERI_TAMPIL);

export const antreanPemateri: JenisAntrean = {
  label: "Pemateri",

  async hitung(db) {
    const [r] = await db.select({ n: count() }).from(speakers).where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select()
      .from(speakers)
      .where(MENUNGGU)
      .orderBy(asc(speakers.createdAt), asc(speakers.id))
      .limit(batas);
    if (!rows.length) return [];

    const relasi = await db
      .select({ pemateriId: lectureSpeakers.speakerId, judul: lectures.title, tempat: places.name })
      .from(lectureSpeakers)
      .innerJoin(lectures, eq(lectureSpeakers.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(
        and(
          inArray(
            lectureSpeakers.speakerId,
            rows.map((r) => r.id),
          ),
          KAJIAN_DAN_TEMPAT_TAMPIL,
        ),
      )
      .orderBy(asc(lectures.title));
    const kajianPemateriIni = new Map<string, string[]>();
    for (const r of relasi) {
      const teks = `${r.judul} · ${r.tempat}`;
      kajianPemateriIni.set(r.pemateriId, [...(kajianPemateriIni.get(r.pemateriId) ?? []), teks]);
    }
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.proposerId),
    );

    return rows.map((p) => {
      const daftarKajian = kajianPemateriIni.get(p.id);
      return {
        id: p.id,
        judul: p.honorific ? `${p.honorific} ${p.name}` : p.name,
        subjudul: null,
        rincian: [
          { label: "Gender", nilai: p.gender === "male" ? "Pria" : "Wanita" },
          ...(p.aliases.length ? [{ label: "Alias", nilai: p.aliases.join(", ") }] : []),
          ...(p.links.length ? [{ label: "Link", nilai: p.links.join(", ") }] : []),
          ...(daftarKajian ? [{ label: "Kajian", nilai: daftarKajian.join("; ") }] : []),
        ],
        tautan: { label: "Lihat profil", href: `/pemateri/${p.id}` },
        pengusul: (p.proposerId && pengusul.get(p.proposerId)) || null,
        konfirmasi: null,
        dibuatPada: p.createdAt.toISOString(),
      };
    });
  },

  /** Ditolak: Pemateri hilang dari publik dan dihitung untuk aturan Ditahan pengusulnya. */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, speakers, id);
    const status = keputusan === "setujui" ? "verified" : "rejected";
    await tx.update(speakers).set({ status }).where(eq(speakers.id, id));
    if (status === "rejected" && target.pengusulId) await periksaDitahan(tx, target.pengusulId);
  },
};

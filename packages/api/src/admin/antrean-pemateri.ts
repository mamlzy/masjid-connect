import { kajian, kajianPemateri, pemateri, tempat } from "@workspace/db";
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";

import { periksaDitahan } from "../konfirmasi/verifikasi.ts";
import { bukanUsulanDitahan, KAJIAN_DAN_TEMPAT_TAMPIL } from "../tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

/**
 * Usulan Pemateri yang belum digabung dan bukan milik akun Ditahan. Pemateri tidak
 * dikonfirmasi langsung: ia ikut Terverifikasi bersama Kajian-nya, atau lewat Admin.
 */
const MENUNGGU = and(
  eq(pemateri.status, "usulan"),
  isNull(pemateri.digabungKe),
  bukanUsulanDitahan(pemateri),
);

export const antreanPemateri: JenisAntrean = {
  label: "Pemateri",

  async hitung(db) {
    const [r] = await db.select({ n: count() }).from(pemateri).where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select()
      .from(pemateri)
      .where(MENUNGGU)
      .orderBy(asc(pemateri.dibuatPada), asc(pemateri.id))
      .limit(batas);
    if (!rows.length) return [];

    const relasi = await db
      .select({ pemateriId: kajianPemateri.pemateriId, judul: kajian.judul, tempat: tempat.nama })
      .from(kajianPemateri)
      .innerJoin(kajian, eq(kajianPemateri.kajianId, kajian.id))
      .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
      .where(
        and(
          inArray(
            kajianPemateri.pemateriId,
            rows.map((r) => r.id),
          ),
          KAJIAN_DAN_TEMPAT_TAMPIL,
        ),
      )
      .orderBy(asc(kajian.judul));
    const kajianPemateriIni = new Map<string, string[]>();
    for (const r of relasi) {
      const teks = `${r.judul} · ${r.tempat}`;
      kajianPemateriIni.set(r.pemateriId, [...(kajianPemateriIni.get(r.pemateriId) ?? []), teks]);
    }
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.pengusulId),
    );

    return rows.map((p) => {
      const daftarKajian = kajianPemateriIni.get(p.id);
      return {
        id: p.id,
        judul: p.gelar ? `${p.gelar} ${p.nama}` : p.nama,
        subjudul: null,
        rincian: [
          { label: "Gender", nilai: p.gender === "pria" ? "Pria" : "Wanita" },
          ...(p.alias.length ? [{ label: "Alias", nilai: p.alias.join(", ") }] : []),
          ...(p.link.length ? [{ label: "Link", nilai: p.link.join(", ") }] : []),
          ...(daftarKajian ? [{ label: "Kajian", nilai: daftarKajian.join("; ") }] : []),
        ],
        tautan: { label: "Lihat profil", href: `/pemateri/${p.id}` },
        pengusul: (p.pengusulId && pengusul.get(p.pengusulId)) || null,
        konfirmasi: null,
        dibuatPada: p.dibuatPada.toISOString(),
      };
    });
  },

  /** Ditolak: Pemateri hilang dari publik dan dihitung untuk aturan Ditahan pengusulnya. */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, pemateri, id);
    const status = keputusan === "setujui" ? "terverifikasi" : "ditolak";
    await tx.update(pemateri).set({ status }).where(eq(pemateri.id, id));
    if (status === "ditolak" && target.pengusulId) await periksaDitahan(tx, target.pengusulId);
  },
};

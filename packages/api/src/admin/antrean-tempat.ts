import { places } from "@workspace/db";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { and, asc, count, eq } from "drizzle-orm";

import { hitungKonfirmasi, ubahStatus } from "../konfirmasi/verifikasi.ts";
import { TEMPAT_TAMPIL } from "../tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

/** Usulan Tempat (drop pin) yang tampil ke publik, jadi bukan milik akun Ditahan. */
const MENUNGGU = and(eq(places.status, "proposed"), TEMPAT_TAMPIL);

export const antreanTempat: JenisAntrean = {
  label: "Tempat",

  async hitung(db) {
    const [r] = await db.select({ n: count() }).from(places).where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select()
      .from(places)
      .where(MENUNGGU)
      .orderBy(asc(places.createdAt), asc(places.id))
      .limit(batas);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const konfirmasi = await hitungKonfirmasi(db, "place", ids);
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.proposerId),
    );

    return rows.map((t) => ({
      id: t.id,
      judul: t.name,
      subjudul: PLACE_KIND_LABEL[t.kind],
      rincian: [
        ...(t.address ? [{ label: "Patokan", nilai: t.address }] : []),
        { label: "Koordinat", nilai: `${t.location.y.toFixed(6)}, ${t.location.x.toFixed(6)}` },
        { label: "Zona waktu", nilai: t.timeZone },
      ],
      tautan: { label: "Lihat Tempat", href: `/tempat/${t.id}` },
      pengusul: (t.proposerId && pengusul.get(t.proposerId)) || null,
      konfirmasi: konfirmasi.get(t.id)!,
      dibuatPada: t.createdAt.toISOString(),
    }));
  },

  /** Lewat `ubahStatus`, jadi Ditolak ikut dihitung untuk Ditahan. */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, places, id);
    await ubahStatus(tx, "place", target, keputusan === "setujui" ? "verified" : "rejected");
  },
};

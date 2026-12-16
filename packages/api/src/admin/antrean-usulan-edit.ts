import { editProposals } from "@workspace/db";
import { and, asc, count, eq } from "drizzle-orm";

import { hitungKonfirmasi, ubahStatus } from "../konfirmasi/verifikasi.ts";
import { ringkasUsulanEdit } from "../usulan-edit/ringkasan.ts";
import { USULAN_EDIT_TAMPIL } from "../usulan-edit/tampil.ts";
import { kunciUsulan, muatPengusul, type JenisAntrean } from "./item.ts";

/** Usulan Edit yang tampil ke publik: bukan milik akun Ditahan, Kajian/Tempat-nya tampil. */
const MENUNGGU = and(eq(editProposals.status, "proposed"), USULAN_EDIT_TAMPIL);

const kosong = (s: string | null) => s ?? "(kosong)";

export const antreanUsulanEdit: JenisAntrean = {
  label: "Usulan Edit",

  async hitung(db) {
    const [r] = await db.select({ n: count() }).from(editProposals).where(MENUNGGU);
    return r?.n ?? 0;
  },

  async daftar(db, batas) {
    const rows = await db
      .select()
      .from(editProposals)
      .where(MENUNGGU)
      .orderBy(asc(editProposals.createdAt), asc(editProposals.id))
      .limit(batas);
    if (!rows.length) return [];
    const ringkasan = await ringkasUsulanEdit(db, rows);
    const konfirmasi = await hitungKonfirmasi(
      db,
      "edit_proposal",
      rows.map((r) => r.id),
    );
    const pengusul = await muatPengusul(
      db,
      rows.map((r) => r.proposerId),
    );

    return rows.flatMap((r) => {
      const u = ringkasan.get(r.id);
      if (!u) return [];
      const kajian = u.target.jenis === "kajian";
      const aksi = u.berhenti ? "Berhenti" : kajian ? "Edit Kajian" : "Edit Tempat";
      return [
        {
          id: r.id,
          judul: `${aksi} · ${u.namaTarget}`,
          subjudul: kajian ? u.tempat.nama : null,
          rincian: u.berhenti
            ? [{ label: "Usulan", nilai: "Kajian ini sudah tidak diadakan lagi" }]
            : u.rincian.map((x) => ({
                label: x.label,
                nilai: `${kosong(x.lama)} → ${kosong(x.baru)}`,
              })),
          tautan: kajian
            ? { label: "Lihat Kajian", href: `/kajian/${u.target.id}` }
            : { label: "Lihat Tempat", href: `/tempat/${u.target.id}` },
          pengusul: (r.proposerId && pengusul.get(r.proposerId)) || null,
          konfirmasi: konfirmasi.get(r.id)!,
          dibuatPada: r.createdAt.toISOString(),
        },
      ];
    });
  },

  /** Lewat `ubahStatus`: Terverifikasi menerapkan editnya, Ditolak dihitung untuk Ditahan. */
  async putuskan(tx, id, keputusan) {
    const target = await kunciUsulan(tx, editProposals, id);
    await ubahStatus(
      tx,
      "edit_proposal",
      target,
      keputusan === "setujui" ? "verified" : "rejected",
    );
  },
};

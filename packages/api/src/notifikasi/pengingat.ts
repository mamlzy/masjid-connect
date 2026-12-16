import { pushSubscriptions, users } from "@workspace/db";
import { sesiDiikuti, tambahHari, tanggalLokal } from "@workspace/jadwal";
import { eq, sql } from "drizzle-orm";

import { namaPemateri } from "../bagikan/teks.ts";
import { dataKajianku } from "../kajianku/router.ts";
import { antrekan, type CalonNotifikasi } from "./antrean.ts";
import type { DepsNotifikasi } from "./kirim.ts";

/** Pengingat dikirim untuk Sesi yang mulai dalam sekian menit ke depan. */
export const MENIT_PENGINGAT = 60;

/**
 * Antrekan pengingat untuk Sesi (tidak libur) dari Tempat atau Pemateri yang diikuti,
 * yang mulai dalam {@link MENIT_PENGINGAT} menit ke depan. Dijalankan penjadwal tiap
 * menit; `kunci` per Sesi menjamin satu Sesi diingatkan sekali saja.
 */
export async function antrekanPengingat({ db, clock }: DepsNotifikasi): Promise<void> {
  const sekarang = clock.now();
  const batas = sekarang.getTime() + MENIT_PENGINGAT * 60_000;
  // Tanggal lokal Tempat bisa berbeda sehari dari WIB (WITA/WIT, lewat tengah malam).
  const hariIni = tanggalLokal(sekarang, "WIB");
  const rentang = { dari: tambahHari(hariIni, -1), sampai: tambahHari(hariIni, 1) };

  const penerima = await db
    .selectDistinct({ id: pushSubscriptions.userId })
    .from(pushSubscriptions)
    .innerJoin(users, eq(pushSubscriptions.userId, users.id))
    .where(sql`NOT ('reminder' = ANY(${users.mutedNotificationKinds}))`);

  for (const { id: penggunaId } of penerima) {
    const data = await dataKajianku(db, penggunaId, rentang);
    const calon: CalonNotifikasi[] = sesiDiikuti(data, rentang)
      .filter(
        ({ sesi }) =>
          !sesi.libur && sesi.mulai.getTime() > sekarang.getTime() && sesi.mulai.getTime() <= batas,
      )
      .map(({ kajian, tempat, sesi }) => {
        const menit = Math.round((sesi.mulai.getTime() - sekarang.getTime()) / 60_000);
        const jam = `${sesi.perkiraan ? "~" : ""}${sesi.jamMulai} ${tempat.zonaWaktu}`;
        const pemateri = sesi.pemateri
          .map((p) => namaPemateri({ honorific: p.gelar, name: p.nama }))
          .join(", ");
        return {
          penggunaId,
          jenis: "reminder",
          kunci: `pengingat:${kajian.id}:${sesi.tanggal}`,
          judul: `${menit >= 55 ? "1 jam" : `${menit} menit`} lagi: ${kajian.judul}`,
          isi: `${jam} di ${tempat.nama}${pemateri ? ` · ${pemateri}` : ""}`,
          url: `/kajian/${kajian.id}`,
          berlakuSampai: sesi.mulai,
        };
      });
    await antrekan(db, calon);
  }
}

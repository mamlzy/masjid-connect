import { kajian, pengguna, tempat } from "@workspace/db";
import { and, inArray, ne, sql, type AnyColumn, type SQL } from "drizzle-orm";

/**
 * Filter tampilan publik: buang Usulan yang pengusulnya Ditahan. Data yang sudah
 * Terverifikasi tetap tampil, karena sudah dibenarkan akun lain atau Admin.
 * Pakai untuk tabel apa pun yang punya kolom `status` dan `pengusulId`.
 */
export function bukanUsulanDitahan(kolom: { status: AnyColumn; pengusulId: AnyColumn }): SQL {
  return sql`NOT (${kolom.status} = 'usulan' AND EXISTS (
    SELECT 1 FROM ${pengguna} WHERE ${pengguna.id} = ${kolom.pengusulId} AND ${pengguna.ditahan}
  ))`;
}

/** Tempat yang boleh tampil ke publik: bukan Ditolak, bukan Usulan akun Ditahan. */
export const TEMPAT_TAMPIL = and(ne(tempat.status, "ditolak"), bukanUsulanDitahan(tempat))!;

/** Kajian yang boleh tampil ke publik, di Tempat yang juga tampil (query harus join `tempat`). */
export const KAJIAN_DAN_TEMPAT_TAMPIL = and(
  // Sama dengan KAJIAN_TAMPIL (kajian/sesi.ts); ditulis ulang agar tidak saling impor.
  inArray(kajian.status, ["usulan", "terverifikasi"]),
  bukanUsulanDitahan(kajian),
  TEMPAT_TAMPIL,
)!;

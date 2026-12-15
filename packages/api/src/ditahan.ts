import { pengguna } from "@workspace/db";
import { sql, type AnyColumn, type SQL } from "drizzle-orm";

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

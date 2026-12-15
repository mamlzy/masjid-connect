import type { Hari, NamaSholat } from "@workspace/jadwal";
import { z } from "zod";

export const TanggalSchema = z.iso.date();
export const ZonaWaktuSchema = z.enum(["WIB", "WITA", "WIT"]);
/** Status data yang tampil ke publik (Ditolak dan Berhenti tidak pernah tampil). */
export const StatusTampilSchema = z.enum(["usulan", "terverifikasi"]);
export const JamSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const HariSchema = z.enum([
  "senin",
  "selasa",
  "rabu",
  "kamis",
  "jumat",
  "sabtu",
  "ahad",
] as const satisfies readonly Hari[]);
export const NamaSholatSchema = z.enum([
  "subuh",
  "dzuhur",
  "ashar",
  "maghrib",
  "isya",
] as const satisfies readonly NamaSholat[]);

/** Bentuk `Pola` dari @workspace/jadwal. */
export const PolaSchema = z.discriminatedUnion("jenis", [
  z.object({ jenis: z.literal("mingguan"), hari: z.array(HariSchema) }),
  z.object({ jenis: z.literal("bulanan"), hari: HariSchema, pekanKe: z.array(z.number().int()) }),
  z.object({ jenis: z.literal("sekali"), tanggal: TanggalSchema }),
]);

/** Bentuk `WaktuKajian` dari @workspace/jadwal. */
export const WaktuKajianSchema = z.discriminatedUnion("jenis", [
  z.object({ jenis: z.literal("jam"), jam: JamSchema }),
  z.object({ jenis: z.literal("bada"), sholat: NamaSholatSchema }),
]);

/** Pemateri secukupnya untuk kartu Sesi dan daftar avatar. */
export const PemateriRingkasSchema = z.object({
  id: z.uuid(),
  nama: z.string(),
  gelar: z.string().nullable(),
  gender: z.enum(["pria", "wanita"]),
  status: StatusTampilSchema,
});
export type PemateriRingkas = z.infer<typeof PemateriRingkasSchema>;

export const SesiSchema = z.object({
  tanggal: TanggalSchema,
  hari: HariSchema,
  /** Jam mulai lokal Tempat. */
  jamMulai: JamSchema,
  /** Waktu mulai absolut, ISO. */
  mulai: z.iso.datetime(),
  /** Jam diperkirakan dari waktu sholat ("~"). */
  perkiraan: z.boolean(),
  libur: z.boolean(),
  berubah: z.boolean(),
  /** Pemateri efektif Sesi ini. */
  pemateri: z.array(PemateriRingkasSchema),
  /** Pemateri menurut pola, hanya bila Sesi ini ganti Pemateri. */
  pemateriSemula: z.array(PemateriRingkasSchema).nullable(),
  /** Perubahan yang berlaku (Ditolak tidak ikut). Usulan tampil sebagai "info jamaah". */
  perubahan: z.array(
    z.object({
      id: z.uuid(),
      jenis: z.enum(["libur", "ganti_pemateri", "ganti_jam"]),
      status: StatusTampilSchema,
    }),
  ),
});
export type SesiKeluaran = z.infer<typeof SesiSchema>;

export const KajianDenganSesiSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["rutin", "sekali"]),
  judul: z.string(),
  tema: z.string().nullable(),
  audiens: z.enum(["umum", "muslimah", "ikhwan"]),
  linkLive: z.string().nullable(),
  catatan: z.string().nullable(),
  status: StatusTampilSchema,
  pola: PolaSchema,
  waktu: WaktuKajianSchema,
  /** Pemateri tetap menurut pola. */
  pemateri: z.array(PemateriRingkasSchema),
  sesi: z.array(SesiSchema),
});
export type KajianDenganSesi = z.infer<typeof KajianDenganSesiSchema>;

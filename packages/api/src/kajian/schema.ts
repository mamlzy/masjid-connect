import type { Hari, NamaSholat } from "@workspace/jadwal";
import { z } from "zod";

export const TanggalSchema = z.iso.date();
export const ZonaWaktuSchema = z.enum(["WIB", "WITA", "WIT"]);
/** Status data yang tampil ke publik (Ditolak dan Berhenti tidak pernah tampil). */
export const StatusTampilSchema = z.enum(["proposed", "verified"]);
export const JamSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const HariSchema = z.enum([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const satisfies readonly Hari[]);
export const NamaSholatSchema = z.enum([
  "fajr",
  "dhuhr",
  "asr",
  "maghrib",
  "isha",
] as const satisfies readonly NamaSholat[]);

/** Bentuk `Pola` dari @workspace/jadwal. */
export const PolaSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("weekly"), days: z.array(HariSchema) }),
  z.object({
    kind: z.literal("monthly"),
    day: HariSchema,
    weeksOfMonth: z.array(z.number().int()),
  }),
  z.object({ kind: z.literal("one_off"), date: TanggalSchema }),
]);

/** Bentuk `WaktuKajian` dari @workspace/jadwal. */
export const WaktuKajianSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), time: JamSchema }),
  z.object({ kind: z.literal("after_prayer"), prayer: NamaSholatSchema }),
]);

/** Pemateri secukupnya untuk kartu Sesi dan daftar avatar. */
export const PemateriRingkasSchema = z.object({
  id: z.uuid(),
  nama: z.string(),
  gelar: z.string().nullable(),
  gender: z.enum(["male", "female"]),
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
      jenis: z.enum(["cancelled", "speaker_changed", "time_changed"]),
      status: StatusTampilSchema,
    }),
  ),
});
export type SesiKeluaran = z.infer<typeof SesiSchema>;

export const KajianDenganSesiSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["recurring", "one_off"]),
  judul: z.string(),
  tema: z.string().nullable(),
  audiens: z.enum(["general", "women", "men"]),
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

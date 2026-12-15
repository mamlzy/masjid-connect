import { kajian, kajianPemateri, pemateri, type Db } from "@workspace/db";
import {
  hariDari,
  jadwalSholat,
  MENIT_BADA,
  tanggalLokal,
  type Hari,
  type Pola,
  type TempatJadwal,
  type WaktuKajian,
} from "@workspace/jadwal";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { bukanUsulanDitahan, PEMATERI_TAMPIL } from "../tampil.ts";
import { PemateriRingkasSchema, PolaSchema, WaktuKajianSchema } from "./schema.ts";
import { KAJIAN_TAMPIL, ringkasPemateri } from "./sesi.ts";

/** Selisih jam terbesar agar dua Kajian dianggap sama. */
export const MENIT_DUPLIKAT = 30;

/** Kajian yang mirip dengan isian Pengguna, untuk ditawari Konfirmasi. */
export const KajianMiripSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["rutin", "sekali"]),
  judul: z.string(),
  status: z.enum(["usulan", "terverifikasi"]),
  pola: PolaSchema,
  waktu: WaktuKajianSchema,
  pemateri: z.array(PemateriRingkasSchema),
});
export type KajianMirip = z.infer<typeof KajianMiripSchema>;

/**
 * Kajian tampil (bukan Usulan akun Ditahan) di Tempat yang sama yang hari polanya beririsan dan waktunya berdekatan
 * (jam berselisih ≤ 30 menit, atau "ba'da" sholat yang sama). Jam pasti dibandingkan
 * dengan perkiraan "ba'da" di lokasi Tempat.
 */
export async function cariKajianMirip(
  db: Pick<Db, "select">,
  isian: { tempatId: string; pola: Pola; waktu: WaktuKajian },
  tempat: TempatJadwal,
  sekarang: Date,
): Promise<KajianMirip[]> {
  const calon = await db
    .select()
    .from(kajian)
    .where(and(eq(kajian.tempatId, isian.tempatId), KAJIAN_TAMPIL, bukanUsulanDitahan(kajian)))
    .orderBy(asc(kajian.dibuatPada), asc(kajian.id));

  const hariIni = tanggalLokal(sekarang, tempat.zonaWaktu);
  const mirip = calon.filter((k) => {
    if (!polaBeririsan(k.pola, isian.pola)) return false;
    const acuan = [k.pola, isian.pola].find((p) => p.jenis === "sekali")?.tanggal ?? hariIni;
    const menitBada = (sholat: keyof ReturnType<typeof jadwalSholat>) =>
      keMenit(jadwalSholat(tempat, acuan)[sholat].jam) + MENIT_BADA;
    return waktuBerdekatan(k.waktu, isian.waktu, menitBada);
  });
  if (!mirip.length) return [];

  const relasi = await db
    .select({ kajianId: kajianPemateri.kajianId, pemateri })
    .from(kajianPemateri)
    .innerJoin(pemateri, eq(kajianPemateri.pemateriId, pemateri.id))
    .where(
      and(
        inArray(
          kajianPemateri.kajianId,
          mirip.map((k) => k.id),
        ),
        PEMATERI_TAMPIL,
      ),
    )
    .orderBy(asc(kajianPemateri.urutan));

  return mirip.map((k) => ({
    id: k.id,
    jenis: k.jenis,
    judul: k.judul,
    status: k.status === "terverifikasi" ? "terverifikasi" : "usulan",
    pola: k.pola,
    waktu: k.waktu,
    pemateri: relasi.filter((r) => r.kajianId === k.id).map((r) => ringkasPemateri(r.pemateri)),
  }));
}

const SEMUA_PEKAN = [1, 2, 3, 4, 5];

/** Pekan ke-N kemunculan hari itu dalam bulannya (tanggal 1-7 = ke-1, ...). */
const pekanKe = (tanggal: string) => Math.ceil(Number(tanggal.slice(8, 10)) / 7);

/** Hari pola dan pekan ke-N tempat Sesi bisa jatuh. */
function slot(pola: Exclude<Pola, { jenis: "sekali" }>): Map<Hari, number[]> {
  return pola.jenis === "mingguan"
    ? new Map(pola.hari.map((h) => [h, SEMUA_PEKAN]))
    : new Map([[pola.hari, pola.pekanKe]]);
}

/** Apakah dua pola bisa menghasilkan Sesi pada tanggal yang sama. */
export function polaBeririsan(a: Pola, b: Pola): boolean {
  if (a.jenis === "sekali" && b.jenis === "sekali") return a.tanggal === b.tanggal;
  if (a.jenis === "sekali" || b.jenis === "sekali") {
    const [sekali, rutin] = a.jenis === "sekali" ? [a, b] : [b, a];
    if (sekali.jenis !== "sekali" || rutin.jenis === "sekali") return false;
    return slot(rutin).get(hariDari(sekali.tanggal))?.includes(pekanKe(sekali.tanggal)) ?? false;
  }
  const sb = slot(b);
  return [...slot(a)].some(([hari, pekan]) => pekan.some((n) => sb.get(hari)?.includes(n)));
}

function waktuBerdekatan(
  a: WaktuKajian,
  b: WaktuKajian,
  menitBada: (sholat: Extract<WaktuKajian, { jenis: "bada" }>["sholat"]) => number,
): boolean {
  if (a.jenis === "bada" && b.jenis === "bada") return a.sholat === b.sholat;
  const menit = (w: WaktuKajian) => (w.jenis === "jam" ? keMenit(w.jam) : menitBada(w.sholat));
  return Math.abs(menit(a) - menit(b)) <= MENIT_DUPLIKAT;
}

function keMenit(jam: string): number {
  return Number(jam.slice(0, 2)) * 60 + Number(jam.slice(3, 5));
}

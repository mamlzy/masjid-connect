import { lectures, lectureSpeakers, speakers, type Db } from "@workspace/db";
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

import { KAJIAN_TAMPIL, PEMATERI_TAMPIL, statusTampil } from "../tampil.ts";
import {
  PemateriRingkasSchema,
  PolaSchema,
  WaktuKajianSchema,
  StatusTampilSchema,
} from "./schema.ts";
import { ringkasPemateri } from "./sesi.ts";

/** Selisih jam terbesar agar dua Kajian dianggap sama. */
export const MENIT_DUPLIKAT = 30;

/** Kajian yang mirip dengan isian Pengguna, untuk ditawari Konfirmasi. */
export const KajianMiripSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["recurring", "one_off"]),
  judul: z.string(),
  status: StatusTampilSchema,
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
    .from(lectures)
    .where(and(eq(lectures.placeId, isian.tempatId), KAJIAN_TAMPIL))
    .orderBy(asc(lectures.createdAt), asc(lectures.id));

  const hariIni = tanggalLokal(sekarang, tempat.zonaWaktu);
  const mirip = calon.filter((k) => {
    if (!polaBeririsan(k.pattern, isian.pola)) return false;
    const acuan = [k.pattern, isian.pola].find((p) => p.kind === "one_off")?.date ?? hariIni;
    const menitBada = (sholat: keyof ReturnType<typeof jadwalSholat>) =>
      keMenit(jadwalSholat(tempat, acuan)[sholat].jam) + MENIT_BADA;
    return waktuBerdekatan(k.timing, isian.waktu, menitBada);
  });
  if (!mirip.length) return [];

  const relasi = await db
    .select({ kajianId: lectureSpeakers.lectureId, pemateri: speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .where(
      and(
        inArray(
          lectureSpeakers.lectureId,
          mirip.map((k) => k.id),
        ),
        PEMATERI_TAMPIL,
      ),
    )
    .orderBy(asc(lectureSpeakers.position));

  return mirip.map((k) => ({
    id: k.id,
    jenis: k.kind,
    judul: k.title,
    status: statusTampil(k.status),
    pola: k.pattern,
    waktu: k.timing,
    pemateri: relasi.filter((r) => r.kajianId === k.id).map((r) => ringkasPemateri(r.pemateri)),
  }));
}

const SEMUA_PEKAN = [1, 2, 3, 4, 5];

/** Pekan ke-N kemunculan hari itu dalam bulannya (tanggal 1-7 = ke-1, ...). */
const pekanKe = (tanggal: string) => Math.ceil(Number(tanggal.slice(8, 10)) / 7);

/** Hari pola dan pekan ke-N tempat Sesi bisa jatuh. */
function slot(pola: Exclude<Pola, { kind: "one_off" }>): Map<Hari, number[]> {
  return pola.kind === "weekly"
    ? new Map(pola.days.map((h) => [h, SEMUA_PEKAN]))
    : new Map([[pola.day, pola.weeksOfMonth]]);
}

/** Apakah dua pola bisa menghasilkan Sesi pada tanggal yang sama. */
export function polaBeririsan(a: Pola, b: Pola): boolean {
  if (a.kind === "one_off" && b.kind === "one_off") return a.date === b.date;
  if (a.kind === "one_off" || b.kind === "one_off") {
    const [sekali, rutin] = a.kind === "one_off" ? [a, b] : [b, a];
    if (sekali.kind !== "one_off" || rutin.kind === "one_off") return false;
    return slot(rutin).get(hariDari(sekali.date))?.includes(pekanKe(sekali.date)) ?? false;
  }
  const sb = slot(b);
  return [...slot(a)].some(([hari, pekan]) => pekan.some((n) => sb.get(hari)?.includes(n)));
}

function waktuBerdekatan(
  a: WaktuKajian,
  b: WaktuKajian,
  menitBada: (sholat: Extract<WaktuKajian, { kind: "after_prayer" }>["prayer"]) => number,
): boolean {
  if (a.kind === "after_prayer" && b.kind === "after_prayer") return a.prayer === b.prayer;
  const menit = (w: WaktuKajian) => (w.kind === "fixed" ? keMenit(w.time) : menitBada(w.prayer));
  return Math.abs(menit(a) - menit(b)) <= MENIT_DUPLIKAT;
}

function keMenit(jam: string): number {
  return Number(jam.slice(0, 2)) * 60 + Number(jam.slice(3, 5));
}

import { genderDariGelar, type Gender } from "@workspace/db/gelar";
import { AUDIENCE_LABEL, PRAYER_LABEL } from "@workspace/db/label";
import {
  HARI,
  namaHari,
  type Hari,
  type NamaSholat,
  type Pola,
  type WaktuKajian,
} from "@workspace/jadwal";

import type { Inputs } from "@/lib/orpc";

export type UsulanKajianInput = Inputs["kajian"]["usulkan"];

export type JenisPola = Pola["kind"];
export type Audiens = keyof typeof AUDIENCE_LABEL;

/** Pemateri di form: yang sudah ada (dari pencarian) atau usulan baru. */
export type PemateriIsian =
  | { jenis: "ada"; id: string; nama: string; gelar: string | null; gender: Gender }
  | {
      jenis: "baru";
      kunci: string;
      nama: string;
      gelar: string;
      alias: string;
      gender: Gender | null;
    };

export interface IsianKajian {
  judul: string;
  jenisPola: JenisPola;
  hariMingguan: Hari[];
  hariBulanan: Hari | null;
  pekanKe: number[];
  tanggal: string;
  jenisWaktu: WaktuKajian["kind"];
  jam: string;
  sholat: NamaSholat | null;
  pemateri: PemateriIsian[];
  tema: string;
  audiens: Audiens;
  linkLive: string;
  catatan: string;
}

export const ISIAN_AWAL: IsianKajian = {
  judul: "",
  jenisPola: "weekly",
  hariMingguan: [],
  hariBulanan: null,
  pekanKe: [],
  tanggal: "",
  jenisWaktu: "fixed",
  jam: "",
  sholat: null,
  pemateri: [],
  tema: "",
  audiens: "general",
  linkLive: "",
  catatan: "",
};

export type KolomIsian =
  | "judul"
  | "pola"
  | "waktu"
  | "linkLive"
  | `pemateri.${string}.nama`
  | `pemateri.${string}.gender`;
export type KesalahanIsian = Partial<Record<KolomIsian, string>>;

/** Gender Pemateri baru: dari gelar, atau isian Pengguna bila gelarnya netral. */
export const genderPemateriBaru = (p: Extract<PemateriIsian, { jenis: "baru" }>) =>
  genderDariGelar(p.gelar) ?? p.gender;

/**
 * Pesan singkat per kolom; sama dengan aturan server (`kajian.usulkan`), supaya Pengguna
 * tahu masalahnya sebelum mengirim. `hariIni` = tanggal hari ini di Tempat.
 */
export function validasiIsian(isian: IsianKajian, hariIni: string): KesalahanIsian {
  const salah: KesalahanIsian = {};
  if (!isian.judul.trim()) salah.judul = "Judul wajib diisi";

  if (isian.jenisPola === "weekly" && !isian.hariMingguan.length) {
    salah.pola = "Pilih minimal satu hari";
  } else if (isian.jenisPola === "monthly") {
    if (!isian.hariBulanan) salah.pola = "Pilih harinya";
    else if (!isian.pekanKe.length) salah.pola = "Pilih minimal satu pekan";
  } else if (isian.jenisPola === "one_off") {
    if (!isian.tanggal) salah.pola = "Pilih tanggalnya";
    else if (isian.tanggal < hariIni) salah.pola = "Tanggal sudah lewat";
  }

  if (isian.jenisWaktu === "fixed" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(isian.jam)) {
    salah.waktu = isian.jam ? "Jam tidak valid" : "Isi jamnya";
  } else if (isian.jenisWaktu === "after_prayer" && !isian.sholat) {
    salah.waktu = "Pilih sholatnya";
  }

  if (isian.linkLive.trim() && !/^https?:\/\/\S+\.\S+/.test(isian.linkLive.trim())) {
    salah.linkLive = "Link live harus berupa URL";
  }

  for (const p of isian.pemateri) {
    if (p.jenis !== "baru") continue;
    if (!p.nama.trim()) salah[`pemateri.${p.kunci}.nama`] = "Nama Pemateri wajib diisi";
    if (!genderPemateriBaru(p)) salah[`pemateri.${p.kunci}.gender`] = "Pilih gender";
  }
  return salah;
}

function polaDari(isian: IsianKajian): Pola {
  switch (isian.jenisPola) {
    case "weekly":
      return { kind: "weekly", days: HARI.filter((h) => isian.hariMingguan.includes(h)) };
    case "monthly":
      return {
        kind: "monthly",
        day: isian.hariBulanan!,
        weeksOfMonth: isian.pekanKe.toSorted((a, b) => a - b),
      };
    case "one_off":
      return { kind: "one_off", date: isian.tanggal };
  }
}

const opsional = (s: string) => s.trim() || undefined;

/** Isian yang sudah lolos `validasiIsian` menjadi input `kajian.usulkan`. */
export function keInput(tempatId: string, isian: IsianKajian): UsulanKajianInput {
  return {
    tempatId,
    judul: isian.judul.trim(),
    pola: polaDari(isian),
    waktu:
      isian.jenisWaktu === "fixed"
        ? { kind: "fixed", time: isian.jam }
        : { kind: "after_prayer", prayer: isian.sholat! },
    pemateri: isian.pemateri.map((p) =>
      p.jenis === "ada"
        ? { id: p.id }
        : {
            baru: {
              nama: p.nama.trim(),
              gelar: opsional(p.gelar),
              gender: genderPemateriBaru(p) ?? undefined,
              alias: p.alias
                .split(",")
                .map((a) => a.trim())
                .filter(Boolean),
            },
          },
    ),
    tema: opsional(isian.tema),
    audiens: isian.audiens,
    linkLive: opsional(isian.linkLive),
    catatan: opsional(isian.catatan),
  };
}

const daftar = (xs: string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} & ${xs.at(-1)}` : (xs[0] ?? "");

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "Tiap Selasa & Kamis", "Sabtu pekan ke-1 & ke-3", "Ahad, 27 Des 2026". */
export function ringkasPola(pola: Pola): string {
  switch (pola.kind) {
    case "weekly":
      return `Tiap ${daftar(pola.days.map(namaHari))}`;
    case "monthly":
      return `${namaHari(pola.day)} pekan ${daftar(pola.weeksOfMonth.map((n) => `ke-${n}`))}`;
    case "one_off": {
      const [y, m, d] = pola.date.split("-").map(Number);
      const hari = HARI[(new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay() + 6) % 7]!;
      return `${namaHari(hari)}, ${d} ${BULAN[m! - 1]} ${y}`;
    }
  }
}

/** "19:30" atau "ba'da Maghrib". */
export function ringkasWaktu(waktu: UsulanKajianInput["waktu"]): string {
  return waktu.kind === "fixed" ? waktu.time : `ba'da ${PRAYER_LABEL[waktu.prayer]}`;
}

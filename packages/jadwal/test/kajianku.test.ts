import { describe, expect, it } from "vitest";

import { susunKajianku, type DataKajianku, type Pola, type WaktuKajian } from "../src/index.ts";

// Data Kajianku seperti yang disimpan untuk offline, disusun ulang di klien dengan modul jadwal.

const fauzan = { id: "p-fauzan", nama: "Ahmad Fauzan" };
const rizal = { id: "p-rizal", nama: "Rizal Maulana" };
const istiqlal = {
  id: "t-istiqlal",
  nama: "Istiqlal",
  lokasi: { lat: -6.1702, lng: 106.8313 },
  zonaWaktu: "WIB" as const,
};
const cutMeutia = {
  id: "t-cut-meutia",
  nama: "Cut Meutia",
  lokasi: { lat: -6.1867, lng: 106.8335 },
  zonaWaktu: "WIB" as const,
};

const data: DataKajianku<
  { id: string; judul: string; pola: Pola; waktu: WaktuKajian; pemateri: (typeof fauzan)[] },
  typeof istiqlal,
  typeof fauzan
> = {
  rentang: { dari: "2026-12-14", sampai: "2027-01-10" },
  pemateriDiikuti: [fauzan.id],
  tempatDiikuti: [istiqlal.id],
  hadir: [{ kajianId: "k-tafsir", tanggal: "2026-12-15" }],
  kajian: [
    {
      // Tempat diikuti: semua Sesi ikut.
      kajian: {
        id: "k-tafsir",
        judul: "Tafsir Juz 'Amma",
        pola: { kind: "weekly", days: ["tuesday", "thursday"] },
        waktu: { kind: "fixed", time: "19:30" },
        pemateri: [rizal],
      },
      tempat: istiqlal,
      perubahan: [{ id: "u-libur", tanggal: "2026-12-17", kind: "cancelled", status: "proposed" }],
    },
    {
      // Pemateri tetap diikuti.
      kajian: {
        id: "k-sirah",
        judul: "Sirah Nabawiyah",
        pola: { kind: "weekly", days: ["wednesday"] },
        waktu: { kind: "fixed", time: "16:00" },
        pemateri: [fauzan],
      },
      tempat: cutMeutia,
      perubahan: [],
    },
    {
      // Tidak diikuti, kecuali Sesi Sabtu yang Pemateri penggantinya diikuti.
      kajian: {
        id: "k-kahfi",
        judul: "Tadabbur Al-Kahfi",
        pola: { kind: "weekly", days: ["friday", "saturday"] },
        waktu: { kind: "fixed", time: "09:00" },
        pemateri: [rizal],
      },
      tempat: cutMeutia,
      perubahan: [
        {
          id: "u-ganti",
          tanggal: "2026-12-19",
          kind: "speaker_changed",
          pemateri: [fauzan],
          status: "verified",
        },
      ],
    },
  ],
};

/** tanggal -> [kelompok waktu, judul, jam] */
function ringkas(hasil: {
  hari: {
    tanggal: string;
    kelompok: {
      waktu: string;
      sesi: { kajian: { judul: string }; sesi: { jamMulai: string } }[];
    }[];
  }[];
}) {
  return Object.fromEntries(
    hasil.hari
      .filter((h) => h.kelompok.length)
      .map((h) => [
        h.tanggal,
        h.kelompok.flatMap((k) => k.sesi.map((s) => [k.waktu, s.kajian.judul, s.sesi.jamMulai])),
      ]),
  );
}

describe("susunKajianku: timeline sepekan dari data yang diikuti", () => {
  it("menyusun Sesi pekan ini per hari dan waktu sholat, sesuai aturan Ikuti", () => {
    const hasil = susunKajianku(data, { sekarang: new Date("2026-12-15T19:00:00+07:00") });

    expect(hasil.hariIni).toBe("2026-12-15");
    expect(hasil.sekarang).toBe("2026-12-15T12:00:00.000Z");
    expect(hasil.hari.map((h) => `${h.hari} ${h.tanggal}`)).toEqual([
      "monday 2026-12-14",
      "tuesday 2026-12-15",
      "wednesday 2026-12-16",
      "thursday 2026-12-17",
      "friday 2026-12-18",
      "saturday 2026-12-19",
      "sunday 2026-12-20",
    ]);
    expect(ringkas(hasil)).toEqual({
      "2026-12-15": [["isya", "Tafsir Juz 'Amma", "19:30"]],
      "2026-12-16": [["ashar", "Sirah Nabawiyah", "16:00"]],
      "2026-12-17": [["isya", "Tafsir Juz 'Amma", "19:30"]],
      "2026-12-19": [["pagi_siang", "Tadabbur Al-Kahfi", "09:00"]],
    });
  });

  it("Sesi dalam bentuk keluaran API: ISO, Perubahan ringkas, Kehadiran", () => {
    const hasil = susunKajianku(data, { sekarang: new Date("2026-12-15T19:00:00+07:00") });
    const sesi = (tanggal: string) =>
      hasil.hari.find((h) => h.tanggal === tanggal)!.kelompok[0]!.sesi[0]!;

    expect(sesi("2026-12-15")).toMatchObject({
      tempat: istiqlal,
      hadir: true,
      sesi: { mulai: "2026-12-15T12:30:00.000Z", pemateriSemula: null, perubahan: [] },
    });
    expect(sesi("2026-12-17")).toMatchObject({
      hadir: false,
      sesi: { libur: true, perubahan: [{ id: "u-libur", jenis: "cancelled", status: "proposed" }] },
    });
    expect(sesi("2026-12-19").sesi).toMatchObject({
      pemateri: [fauzan],
      pemateriSemula: [rizal],
    });
  });

  it("pekan lain dipilih lewat tanggal; hari ini tetap dari jam WIB", () => {
    const hasil = susunKajianku(data, {
      sekarang: new Date("2026-12-20T23:30:00+07:00"),
      tanggal: "2026-12-22",
    });

    expect(hasil.hariIni).toBe("2026-12-20");
    expect(hasil.hari[0]!.tanggal).toBe("2026-12-21");
    expect(ringkas(hasil)).toEqual({
      "2026-12-22": [["isya", "Tafsir Juz 'Amma", "19:30"]],
      "2026-12-23": [["ashar", "Sirah Nabawiyah", "16:00"]],
      "2026-12-24": [["isya", "Tafsir Juz 'Amma", "19:30"]],
    });
  });
});

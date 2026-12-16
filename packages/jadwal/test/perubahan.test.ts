import { describe, expect, it } from "vitest";

import {
  BATAS_HARI_PERUBAHAN,
  sesiBisaDiubah,
  type Kajian,
  type TempatJadwal,
} from "../src/index.ts";

const JAKARTA: TempatJadwal = { lat: -6.1754, lng: 106.8272, zonaWaktu: "WIB" };
const JAYAPURA: TempatJadwal = { lat: -2.5337, lng: 140.7181, zonaWaktu: "WIT" };

/** Tiap Rabu 19:30. 2026-12-16 adalah Rabu. */
const RABU_MALAM: Kajian<string> = {
  pola: { kind: "weekly", days: ["wednesday"] },
  waktu: { kind: "fixed", time: "19:30" },
  pemateri: [],
};

describe("sesiBisaDiubah: Perubahan hanya untuk Sesi dalam 30 hari ke depan", () => {
  it("batasnya 30 hari", () => {
    expect(BATAS_HARI_PERUBAHAN).toBe(30);
  });

  it.each<[string, string, string, ReturnType<typeof sesiBisaDiubah>["hasil"]]>([
    ["Sesi besok", "2026-12-15T19:00:00+07:00", "2026-12-16", "boleh"],
    ["Sesi hari ini yang belum mulai", "2026-12-16T19:00:00+07:00", "2026-12-16", "boleh"],
    ["Sesi hari ini yang sudah mulai", "2026-12-16T19:30:00+07:00", "2026-12-16", "sudah_lewat"],
    ["Sesi pekan lalu", "2026-12-15T19:00:00+07:00", "2026-12-09", "sudah_lewat"],
    // 2027-01-13 = hari ini + 29, 2027-01-20 = hari ini + 36.
    ["Sesi 29 hari lagi", "2026-12-15T19:00:00+07:00", "2027-01-13", "boleh"],
    ["Sesi 36 hari lagi", "2026-12-15T19:00:00+07:00", "2027-01-20", "terlalu_jauh"],
    ["tanggal tanpa Sesi", "2026-12-15T19:00:00+07:00", "2026-12-17", "tidak_ada_sesi"],
  ])("%s", (_, sekarang, tanggal, hasil) => {
    expect(
      sesiBisaDiubah({ kajian: RABU_MALAM, tempat: JAKARTA, tanggal, sekarang: new Date(sekarang) })
        .hasil,
    ).toBe(hasil);
  });

  it("hari ke-30 masih boleh, hari ke-31 tidak", () => {
    const harian: Kajian<string> = {
      pola: {
        kind: "weekly",
        days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
      },
      waktu: { kind: "fixed", time: "19:30" },
      pemateri: [],
    };
    const sekarang = new Date("2026-12-16T08:00:00+07:00");
    const cek = (tanggal: string) =>
      sesiBisaDiubah({ kajian: harian, tempat: JAKARTA, tanggal, sekarang }).hasil;
    expect(cek("2027-01-15")).toBe("boleh");
    expect(cek("2027-01-16")).toBe("terlalu_jauh");
  });

  it("hari ini dihitung di zona Tempat", () => {
    // 2026-12-16 23:00 WIB = 2026-12-17 01:00 WIT: Sesi Rabu di Jayapura sudah lewat.
    const sekarang = new Date("2026-12-16T23:00:00+07:00");
    expect(
      sesiBisaDiubah({ kajian: RABU_MALAM, tempat: JAYAPURA, tanggal: "2026-12-16", sekarang })
        .hasil,
    ).toBe("sudah_lewat");
  });

  it("mengembalikan Sesi menurut pola bila boleh", () => {
    const r = sesiBisaDiubah({
      kajian: RABU_MALAM,
      tempat: JAKARTA,
      tanggal: "2026-12-16",
      sekarang: new Date("2026-12-15T19:00:00+07:00"),
    });
    expect(r).toMatchObject({
      hasil: "boleh",
      sesi: { tanggal: "2026-12-16", jamMulai: "19:30", libur: false },
    });
  });
});

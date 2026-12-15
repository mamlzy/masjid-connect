import { describe, expect, it } from "vitest";

import { filterDariChip, pilihanHari } from "../src/lib/filter-chip.ts";

describe("filterDariChip: chip penemuan ke filter API", () => {
  it("tanpa chip tidak ada filter", () => {
    expect(filterDariChip([])).toEqual({ filter: undefined, hariIni: false });
  });

  it("setiap chip menjadi satu syarat; rentang waktu digabung dengan urutan tetap", () => {
    expect(
      filterDariChip(["malam", "terverifikasi", "muslimah", "pagi", "live", "hari-ini"]),
    ).toEqual({
      filter: {
        hanyaTerverifikasi: true,
        khususMuslimah: true,
        adaLive: true,
        waktu: ["pagi", "malam"],
      },
      hariIni: true,
    });
  });

  it("Hari ini saja tidak menambah syarat Kajian", () => {
    expect(filterDariChip(["hari-ini"])).toEqual({ filter: undefined, hariIni: true });
  });
});

describe("pilihanHari: pilihan hari di Beranda", () => {
  it("tujuh hari mulai hari ini, dua pertama bernama Hari ini dan Besok", () => {
    // 2026-12-15 adalah Selasa.
    expect(pilihanHari("2026-12-15")).toEqual([
      { tanggal: "2026-12-15", label: "Hari ini" },
      { tanggal: "2026-12-16", label: "Besok" },
      { tanggal: "2026-12-17", label: "Kamis" },
      { tanggal: "2026-12-18", label: "Jumat" },
      { tanggal: "2026-12-19", label: "Sabtu" },
      { tanggal: "2026-12-20", label: "Ahad" },
      { tanggal: "2026-12-21", label: "Senin" },
    ]);
  });
});

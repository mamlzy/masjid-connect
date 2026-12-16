import { describe, expect, it } from "vitest";

import { filterFromChip, dayChoices } from "../src/lib/filter-chip.ts";

describe("filterDariChip: chip penemuan ke filter API", () => {
  it("tanpa chip tidak ada filter", () => {
    expect(filterFromChip([])).toEqual({ filter: undefined, today: false });
  });

  it("setiap chip menjadi satu syarat; rentang waktu digabung dengan urutan tetap", () => {
    expect(filterFromChip(["evening", "verified", "women", "morning", "live", "today"])).toEqual({
      filter: {
        verifiedOnly: true,
        womenOnly: true,
        hasLivestream: true,
        timings: ["morning", "evening"],
      },
      today: true,
    });
  });

  it("Hari ini saja tidak menambah syarat Kajian", () => {
    expect(filterFromChip(["today"])).toEqual({ filter: undefined, today: true });
  });
});

describe("pilihanHari: pilihan hari di Beranda", () => {
  it("tujuh hari mulai hari ini, dua pertama bernama Hari ini dan Besok", () => {
    // 2026-12-15 adalah Selasa.
    expect(dayChoices("2026-12-15")).toEqual([
      { date: "2026-12-15", label: "Hari ini" },
      { date: "2026-12-16", label: "Besok" },
      { date: "2026-12-17", label: "Kamis" },
      { date: "2026-12-18", label: "Jumat" },
      { date: "2026-12-19", label: "Sabtu" },
      { date: "2026-12-20", label: "Ahad" },
      { date: "2026-12-21", label: "Senin" },
    ]);
  });
});

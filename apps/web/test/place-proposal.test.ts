import { describe, expect, it } from "vitest";

import { INITIAL_PLACE_FIELDS, fillFromSuggestion } from "../src/lib/place-proposal.ts";

const suggestion = { name: "Masjid Baiturrahim", kind: "mosque" } as const;

describe("isiDariSaran: saran Nama + Jenis dari hasil pencarian di formulir Usulkan Tempat", () => {
  it("Nama dan Jenis masih kosong: keduanya terisi dari saran", () => {
    expect(fillFromSuggestion(INITIAL_PLACE_FIELDS, suggestion)).toEqual({
      kind: "mosque",
      name: "Masjid Baiturrahim",
      landmark: "",
    });
  });

  it("Nama yang sudah diketik tidak ditimpa, dan Jenis kosong pun tidak diisi", () => {
    const fields = { kind: null, name: "Masjid Al-Ikhlas RW 05", landmark: "dekat pasar" };
    expect(fillFromSuggestion(fields, suggestion)).toEqual(fields);
  });

  it("Nama kosong tapi Jenis sudah dipilih: Nama terisi, Jenis pilihan Pengguna tetap", () => {
    const fields = { kind: "building", name: "  ", landmark: "" } as const;
    expect(fillFromSuggestion(fields, suggestion)).toEqual({
      kind: "building",
      name: "Masjid Baiturrahim",
      landmark: "",
    });
  });

  it("tanpa saran (jalan, minimarket, area): isian tidak berubah", () => {
    expect(fillFromSuggestion(INITIAL_PLACE_FIELDS, null)).toEqual(INITIAL_PLACE_FIELDS);
  });

  describe("memilih masjid lain setelah Nama terisi dari saran", () => {
    const otherSuggestion = { name: "Musholla Al-Furqon", kind: "musalla" } as const;
    const fromSuggestion = fillFromSuggestion(INITIAL_PLACE_FIELDS, suggestion);

    it("Nama dan Jenis dari saran sebelumnya diganti dengan saran baru", () => {
      expect(
        fillFromSuggestion(
          { ...fromSuggestion, landmark: "dekat pasar" },
          otherSuggestion,
          suggestion,
        ),
      ).toEqual({
        kind: "musalla",
        name: "Musholla Al-Furqon",
        landmark: "dekat pasar",
      });
    });

    it("Nama yang sudah diubah Pengguna setelah terisi tidak ditimpa", () => {
      const fields = { ...fromSuggestion, name: "Masjid Baiturrahim Beji" };
      expect(fillFromSuggestion(fields, otherSuggestion, suggestion)).toEqual(fields);
    });

    it("Jenis yang dipilih Pengguna tetap, Nama dari saran tetap diganti", () => {
      const fields = { ...fromSuggestion, kind: "building" } as const;
      expect(fillFromSuggestion(fields, otherSuggestion, suggestion)).toEqual({
        kind: "building",
        name: "Musholla Al-Furqon",
        landmark: "",
      });
    });

    it("memilih hasil tanpa saran (jalan, area) tidak mengosongkan Nama", () => {
      expect(fillFromSuggestion(fromSuggestion, null, suggestion)).toEqual(fromSuggestion);
    });
  });
});

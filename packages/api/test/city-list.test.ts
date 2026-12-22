import { CITY_SHORTCUTS } from "@workspace/db/cities";
import { CITY_LIST } from "@workspace/db/city-list";
import { describe, expect, it } from "vitest";

import { timeZoneFromCoordinates } from "../src/time-zone.ts";

/** Number of [kabupaten, kota] per province in Kepmendagri 300.2.2-2138/2025. */
const OFFICIAL: Record<string, [number, number]> = {
  Aceh: [18, 5],
  "Sumatera Utara": [25, 8],
  "Sumatera Barat": [12, 7],
  Riau: [10, 2],
  Jambi: [9, 2],
  "Sumatera Selatan": [13, 4],
  Bengkulu: [9, 1],
  Lampung: [13, 2],
  "Kepulauan Bangka Belitung": [6, 1],
  "Kepulauan Riau": [5, 2],
  "DKI Jakarta": [1, 5],
  "Jawa Barat": [18, 9],
  "Jawa Tengah": [29, 6],
  "DI Yogyakarta": [4, 1],
  "Jawa Timur": [29, 9],
  Banten: [4, 4],
  Bali: [8, 1],
  "Nusa Tenggara Barat": [8, 2],
  "Nusa Tenggara Timur": [21, 1],
  "Kalimantan Barat": [12, 2],
  "Kalimantan Tengah": [13, 1],
  "Kalimantan Selatan": [11, 2],
  "Kalimantan Timur": [7, 3],
  "Kalimantan Utara": [4, 1],
  "Sulawesi Utara": [11, 4],
  "Sulawesi Tengah": [12, 1],
  "Sulawesi Selatan": [21, 3],
  "Sulawesi Tenggara": [15, 2],
  Gorontalo: [5, 1],
  "Sulawesi Barat": [6, 0],
  Maluku: [9, 2],
  "Maluku Utara": [8, 2],
  Papua: [8, 1],
  "Papua Barat": [7, 0],
  "Papua Selatan": [4, 0],
  "Papua Tengah": [8, 0],
  "Papua Pegunungan": [8, 0],
  "Papua Barat Daya": [5, 1],
};

const byId = new Map(CITY_LIST.map((city) => [city.id, city]));
const zone = (id: string) => {
  const { x, y } = byId.get(id)!.center;
  return timeZoneFromCoordinates(y, x);
};

describe("CITY_LIST", () => {
  it("has every kabupaten and kota of every province, plus Jakarta as a whole", () => {
    const counts: typeof OFFICIAL = {};
    for (const { id, name, province } of CITY_LIST) {
      if (id === "jakarta") continue;
      const count = (counts[province] ??= [0, 0]);
      count[name.startsWith("Kota ") ? 1 : 0]++;
      expect(name).toMatch(/^(Kota|Kabupaten) \S/);
    }

    expect(counts).toEqual(OFFICIAL);
    expect(CITY_LIST).toHaveLength(514 + 1);
  });

  it("has unique ids and names", () => {
    expect(byId.size).toBe(CITY_LIST.length);
    expect(new Set(CITY_LIST.map((city) => city.name)).size).toBe(CITY_LIST.length);
  });

  it("has every centre in Indonesia, with a time zone", () => {
    expect(CITY_LIST.filter((city) => zone(city.id) === null)).toEqual([]);
    expect(["kota-medan", "kota-makassar", "kota-jayapura"].map(zone)).toEqual([
      "WIB",
      "WITA",
      "WIT",
    ]);
  });

  it("keeps the six old ids, with their old centres", () => {
    expect(
      ["jakarta", "bogor", "depok", "tangerang", "bekasi", "bandung"].map((id) => {
        const { name, center } = byId.get(id)!;
        return [id, name, center.y, center.x];
      }),
    ).toEqual([
      ["jakarta", "Jakarta", -6.1754, 106.8272],
      ["bogor", "Kota Bogor", -6.5971, 106.7972],
      ["depok", "Kota Depok", -6.4025, 106.8186],
      ["tangerang", "Kota Tangerang", -6.1783, 106.6403],
      ["bekasi", "Kota Bekasi", -6.2383, 106.9896],
      ["bandung", "Kota Bandung", -6.9175, 107.6191],
    ]);
    expect(CITY_SHORTCUTS.map((city) => city.center)).toEqual(
      CITY_SHORTCUTS.map((city) => byId.get(city.id)!.center),
    );
  });

  // Latitude and longitude from the articles about these towns on id.wikipedia.org.
  it.each([
    ["kabupaten-serang", "Ciruas", -6.0939, 106.2442],
    ["kabupaten-blitar", "Kanigoro", -8.1299, 112.2203],
    ["kabupaten-tegal", "Slawi", -6.9742, 109.1397],
    ["kabupaten-aceh-besar", "Kota Jantho", 5.3, 95.6333],
    ["kabupaten-badung", "Mangupura", -8.6028, 115.1786],
    ["kabupaten-maluku-tenggara", "Langgur (Kei Kecil)", -5.6733, 132.7366],
    ["kabupaten-kepulauan-sangihe", "Tahuna", 3.6364, 125.4636],
    ["kabupaten-kepulauan-talaud", "Melonguane", 3.9985, 126.6814],
  ])("puts %s at its capital, %s", (id, _capital, latitude, longitude) => {
    const { x, y } = byId.get(id)!.center;
    // Within about 5 km.
    expect(Math.hypot(x - longitude, y - latitude)).toBeLessThan(0.05);
  });

  it("gives a kota and a kabupaten with the same name different ids", () => {
    expect(byId.get("bogor")!.name).toBe("Kota Bogor");
    expect(byId.get("kabupaten-bogor")!.name).toBe("Kabupaten Bogor");
    expect(byId.get("kota-malang")!.name).toBe("Kota Malang");
    expect(byId.get("kabupaten-malang")!.name).toBe("Kabupaten Malang");
  });
});

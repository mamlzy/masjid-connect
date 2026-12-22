import type { City } from "@workspace/db/cities";
import { describe, expect, it } from "vitest";

import { nearestCity, searchCities, shortCityName } from "../src/lib/cities.ts";

const city = (name: string, province: string, y: number, x: number, id = name): City => ({
  id,
  name,
  province,
  center: { x, y },
});

const LIST = [
  city("Kota Bandung", "Jawa Barat", -6.9175, 107.6191),
  city("Kabupaten Bandung", "Jawa Barat", -7.0253, 107.5198),
  city("Kabupaten Bandung Barat", "Jawa Barat", -6.8433, 107.5023),
  city("Kota Bogor", "Jawa Barat", -6.5971, 106.7972),
  city("Kabupaten Bogor", "Jawa Barat", -6.4797, 106.8243),
  city("Jakarta", "DKI Jakarta", -6.1754, 106.8272, "jakarta"),
  city("Kota Jakarta Pusat", "DKI Jakarta", -6.1862, 106.8341),
  city("Kabupaten Sidoarjo", "Jawa Timur", -7.4478, 112.7183),
  city("Kota Surabaya", "Jawa Timur", -7.2459, 112.7378),
  city("Kota Tanjungpinang", "Kepulauan Riau", 0.9186, 104.4461),
];
const short = (name: string) =>
  shortCityName(
    LIST.find((c) => c.name === name)!,
    LIST,
  );
const search = (text: string) => searchCities(LIST, text).map((c) => c.name);

describe("searchCities", () => {
  it("ignores case and surrounding spaces", () => {
    expect(search("  sUrAbAyA ")).toEqual(["Kota Surabaya"]);
  });

  it("returns every area with that name, exact names first", () => {
    expect(search("bandung")).toEqual([
      "Kota Bandung",
      "Kabupaten Bandung",
      "Kabupaten Bandung Barat",
    ]);
  });

  it("understands the type, also abbreviated", () => {
    expect(search("kabupaten bogor")).toEqual(["Kabupaten Bogor"]);
    expect(search("Kab. Bogor")).toEqual(["Kabupaten Bogor"]);
    expect(search("kota bogor")).toEqual(["Kota Bogor"]);
  });

  it("matches the province too, after matches on the name", () => {
    expect(search("jawa timur")).toEqual(["Kabupaten Sidoarjo", "Kota Surabaya"]);
    expect(search("jakarta")).toEqual(["Jakarta", "Kota Jakarta Pusat"]);
  });

  it("does not depend on how a compound name is spaced", () => {
    expect(search("tanjung pinang")).toEqual(["Kota Tanjungpinang"]);
  });

  it("returns nothing for one letter or an unknown name", () => {
    expect(search("b")).toEqual([]);
    expect(search("atlantis")).toEqual([]);
  });
});

describe("shortCityName", () => {
  it("drops the type when no other area has that name", () => {
    expect(short("Kota Surabaya")).toBe("Surabaya");
    expect(short("Kabupaten Sidoarjo")).toBe("Sidoarjo");
    expect(short("Jakarta")).toBe("Jakarta");
  });

  it("keeps the type when a kota and a kabupaten share the name", () => {
    expect(short("Kota Bogor")).toBe("Kota Bogor");
    expect(short("Kabupaten Bogor")).toBe("Kabupaten Bogor");
  });
});

describe("nearestCity", () => {
  it("finds the kabupaten/kota with the nearest centre", () => {
    expect(nearestCity(LIST, { lat: -7.2905, lng: 112.7398 })?.name).toBe("Kota Surabaya");
    expect(nearestCity(LIST, { lat: -7.45, lng: 112.7 })?.name).toBe("Kabupaten Sidoarjo");
  });

  it("names the kota inside Jakarta, not the province-wide entry", () => {
    expect(nearestCity(LIST, { lat: -6.1754, lng: 106.8272 })?.name).toBe("Kota Jakarta Pusat");
  });

  it("finds nothing far outside Indonesia", () => {
    expect(nearestCity(LIST, { lat: 21.4225, lng: 39.8262 })).toBeNull();
  });
});

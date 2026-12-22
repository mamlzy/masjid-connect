import { describe, expect, it } from "vitest";

import { buildCities, type AdminArea, type Spot } from "../src/osm/cities.ts";

/** A square area with its south-west corner at (x, y). */
const square = (x: number, y: number, size: number): AdminArea["polygons"] => [
  [
    [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
      [x, y],
    ],
  ],
];
const area = (id: number, level: 4 | 5, tags: Record<string, string>, more = {}): AdminArea => ({
  id,
  level,
  tags,
  polygons: square(107, -7, 1),
  centre: null,
  ...more,
});
const town = (name: string, x: number, y: number, tags = {}): Spot => ({
  tags: { name, place: "town", ...tags },
  location: { x, y },
});

const JAWA_BARAT = area(
  1,
  4,
  { name: "Jawa Barat", "ISO3166-2": "ID-JB" },
  { polygons: square(106, -8, 3) },
);
const build = (areas: AdminArea[], spots: Spot[] = []) =>
  buildCities([JAWA_BARAT, ...areas], spots);
const office = (name: string, x: number, y: number): Spot => ({
  tags: { name, amenity: "townhall" },
  location: { x, y },
});

describe("buildCities", () => {
  it("names areas with their type and gives same-named ones different ids", () => {
    const { cities } = build([
      area(2, 5, { name: "Garut", official_name: "Kabupaten Garut" }),
      area(3, 5, { name: "Cirebon", wikipedia: "id:Kabupaten Cirebon" }),
      area(4, 5, { name: "Cirebon", official_name: "Kota Cirebon" }),
    ]);

    expect(cities.map(({ id, name, province }) => [id, name, province])).toEqual([
      ["kota-cirebon", "Kota Cirebon", "Jawa Barat"],
      ["kabupaten-cirebon", "Kabupaten Cirebon", "Jawa Barat"],
      ["kabupaten-garut", "Kabupaten Garut", "Jawa Barat"],
    ]);
  });

  it("reads the type from the ministry code first, and cleans up OSM's names", () => {
    const { cities } = build([
      area(2, 5, {
        name: "Langsa",
        official_name: "Kabupaten Langsa",
        "ref:ID:kemendagri": "11.74",
      }),
      area(3, 5, { name: "Labuhanbatu", "ref:ID:kemendagri": "12.10" }),
      area(4, 5, { name: "Batang", wikipedia: "en:Batang Regency" }),
      area(5, 5, { name: "Kab Serang", official_name: "Kabupaten Serang" }),
      area(6, 5, { name: "Nias Regency", "ref:kemendagri": "12.04" }),
    ]);

    expect(cities.map((city) => city.name)).toEqual([
      "Kabupaten Batang",
      "Kabupaten Labuhanbatu",
      "Kota Langsa",
      "Kabupaten Nias",
      "Kabupaten Serang",
    ]);
  });

  it("places areas of a province whose border the extract cuts off by its nearest capital", () => {
    const cutOff = (id: number, name: string, iso: string, x: number, y: number) =>
      area(id, 4, { name, "ISO3166-2": iso }, { polygons: [], centre: { x, y } });
    const { cities } = build([
      cutOff(2, "Kepulauan Riau", "ID-KR", 104.45, 0.92),
      cutOff(3, "Kalimantan Utara", "ID-KU", 117.36, 2.84),
      area(4, 5, { name: "Batam", official_name: "Kota Batam" }, { polygons: square(104, 1, 0.2) }),
      // Its own border is cut off too.
      area(
        5,
        5,
        { name: "Nunukan", official_name: "Kabupaten Nunukan" },
        { polygons: [], centre: { x: 117.65, y: 4.14 } },
      ),
      // Malaysian: "Kota" in its name does not make it a kota.
      area(6, 5, { name: "Kota Kinabalu" }, { polygons: square(116, 5.9, 0.2) }),
    ]);

    expect(cities.map(({ name, province }) => [name, province])).toEqual([
      ["Kota Batam", "Kepulauan Riau"],
      ["Kabupaten Nunukan", "Kalimantan Utara"],
    ]);
  });

  it("keeps the shortcut's id and centre for the kota it stands for", () => {
    const { cities } = build(
      [
        area(
          2,
          5,
          { name: "Bandung", official_name: "Kota Bandung" },
          { centre: { x: 107.5, y: -6.5 } },
        ),
      ],
      [],
    );

    expect(cities).toEqual([
      {
        id: "bandung",
        name: "Kota Bandung",
        province: "Jawa Barat",
        center: { x: 107.6191, y: -6.9175 },
      },
    ]);
  });

  it("adds one entry for all of DKI Jakarta next to its kota", () => {
    const { cities } = buildCities(
      [
        area(1, 4, { name: "Daerah Khusus Ibukota Jakarta", "ISO3166-2": "ID-JK" }),
        area(2, 5, { name: "Jakarta Pusat", official_name: "Kota Administrasi Jakarta Pusat" }),
      ],
      [],
    );

    expect(cities.map(({ id, name }) => [id, name])).toEqual([
      ["jakarta", "Jakarta"],
      ["kota-jakarta-pusat", "Kota Jakarta Pusat"],
    ]);
  });

  it("uses OSM's administrative centre first", () => {
    const { cities, centreSources } = build(
      [area(2, 5, { name: "Kabupaten Garut" }, { centre: { x: 107.90001, y: -6.2 } })],
      [town("Garut", 107.3, -6.3)],
    );

    expect(cities[0]!.center).toEqual({ x: 107.9, y: -6.2 });
    expect(centreSources).toEqual({ "Kabupaten Garut": "admin_centre" });
  });

  it("prefers the capital we name over a bigger town, and over a wrong administrative centre", () => {
    const { cities, centreSources, missingCapitals } = build(
      [
        area(2, 5, { name: "Kabupaten Serang" }, { polygons: square(107, -7, 0.5) }),
        area(
          3,
          5,
          { name: "Kabupaten Kepulauan Talaud" },
          { polygons: square(108, -7, 0.5), centre: { x: 108.4, y: -6.9 } },
        ),
      ],
      [
        town("Anyer", 107.1, -6.9, { place: "city", population: "90000" }),
        town("Ciruas", 107.2, -6.8, { place: "village" }),
        town("Ciruas", 107.3, -6.7),
        // Another place with that name, outside the area.
        town("Ciruas", 107.8, -6.8, { place: "city" }),
        town("Melonguane", 108.2, -6.6),
      ],
    );

    expect(cities.map(({ name, center }) => [name, center])).toEqual([
      ["Kabupaten Kepulauan Talaud", { x: 108.2, y: -6.6 }],
      ["Kabupaten Serang", { x: 107.3, y: -6.7 }],
    ]);
    expect(centreSources["Kabupaten Serang"]).toBe("capital");
    expect(missingCapitals).toEqual([]);
  });

  it("reports a capital we name that OSM does not have, and falls back", () => {
    const { cities, missingCapitals } = build(
      [area(2, 5, { name: "Kabupaten Serang" })],
      [town("Anyer", 107.1, -6.9)],
    );

    expect(cities[0]!.center).toEqual({ x: 107.1, y: -6.9 });
    expect(missingCapitals).toEqual(["Kabupaten Serang: Ciruas"]);
  });

  it("without one uses the town tagged as the seat, even when another is bigger", () => {
    const bigger = town("Cileungsi", 107.1, -6.1, { place: "city", population: "290000" });
    for (const seat of [{ capital: "5" }, { admin_level: "5" }]) {
      const { cities, centreSources } = build(
        [area(2, 5, { name: "Kabupaten Garut" })],
        [bigger, town("Cibinong", 107.4, -6.4, seat)],
      );

      expect(cities[0]!.center).toEqual({ x: 107.4, y: -6.4 });
      expect(centreSources).toEqual({ "Kabupaten Garut": "seat" });
    }
  });

  it("then the regent's or mayor's office, whichever the area has", () => {
    const spots = [
      town("Garut", 107.1, -6.1),
      office("Balai Kota Lama", 107.2, -6.2),
      office("Rumah Dinas Bupati Garut", 107.3, -6.3),
      office("Kantor Bupati Garut", 107.4, -6.4),
      office("Kantor Wali Kota Garut", 107.5, -6.5),
    ];
    const kabupaten = build([area(2, 5, { name: "Kabupaten Garut" })], spots);
    const kota = build([area(2, 5, { name: "Kota Garut" })], spots.slice(2));

    expect(kabupaten.cities[0]!.center).toEqual({ x: 107.4, y: -6.4 });
    expect(kabupaten.centreSources).toEqual({ "Kabupaten Garut": "office" });
    expect(kota.cities[0]!.center).toEqual({ x: 107.5, y: -6.5 });
  });

  it("then the town with the area's name", () => {
    const { cities, centreSources } = build(
      [area(2, 5, { name: "Kabupaten Garut" })],
      [town("Besar", 107.1, -6.1, { population: "290000" }), town("Garut", 107.4, -6.4)],
    );

    expect(cities[0]!.center).toEqual({ x: 107.4, y: -6.4 });
    expect(centreSources).toEqual({ "Kabupaten Garut": "town" });
  });

  it("then the biggest town inside the area", () => {
    const { cities, centreSources } = build(
      [area(2, 5, { name: "Kabupaten Garut" })],
      [
        town("Kecil", 107.1, -6.1, { population: "100" }),
        town("Besar", 107.2, -6.2, { population: "90000" }),
        town("Di luar", 105.1, -6.2, { place: "city" }),
      ],
    );

    expect(cities[0]!.center).toEqual({ x: 107.2, y: -6.2 });
    expect(centreSources).toEqual({ "Kabupaten Garut": "town" });
  });

  it("with no town at all uses a point inside the area, even when its middle is outside", () => {
    // A "U": the middle of its bounding box is in the gap.
    const u: AdminArea["polygons"] = [
      [
        [
          [107, -7],
          [108, -7],
          [108, -6],
          [107.8, -6],
          [107.8, -6.9],
          [107.2, -6.9],
          [107.2, -6],
          [107, -6],
          [107, -7],
        ],
      ],
    ];
    const { cities, centreSources } = build([
      area(2, 5, { name: "Kabupaten Garut" }, { polygons: u }),
    ]);

    const { x, y } = cities[0]!.center;
    expect(y).toBeCloseTo(-6.5);
    expect((x > 107 && x < 107.2) || (x > 107.8 && x < 108)).toBe(true);
    expect(centreSources).toEqual({ "Kabupaten Garut": "inside" });
  });

  it("leaves out foreign areas and reports Indonesian ones it cannot use", () => {
    const { cities, problems } = build([
      area(2, 5, { name: "Kuching" }, { polygons: square(110, 1, 1) }),
      area(6, 5, { name: "Kota Yogyakarta" }),
      area(3, 5, { name: "Entah" }),
      area(4, 5, { name: "Kabupaten Garut" }),
      area(5, 5, { name: "Garut", official_name: "Kabupaten Garut" }),
    ]);

    expect(cities.map((city) => city.name)).toEqual(["Kabupaten Garut", "Kota Yogyakarta"]);
    expect(problems).toEqual([
      "r3 Entah: neither kota nor kabupaten",
      "r5 Kabupaten Garut: same name as an earlier area",
    ]);
  });
});

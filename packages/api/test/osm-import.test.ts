import { places as placesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { importOsmPlaces, type OsmFeature } from "../src/osm/import.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture } from "./support/seed.ts";

function mosque(
  id: number,
  location: OsmFeature["location"],
  tags: Record<string, string> = {},
  type: OsmFeature["type"] = "node",
): OsmFeature {
  return {
    type,
    id,
    location,
    tags: { amenity: "place_of_worship", religion: "muslim", ...tags },
  };
}

describe("impor OSM", () => {
  const t = useSeam1();

  const runImport = (features: OsmFeature[]) =>
    importOsmPlaces(t.db, features, { now: t.clock.now(), source: "contoh" });
  const nodeOsm = (id: number) => t.anonymous().place.fromOsm({ type: "node", id });

  it("menjadikan fitur OSM Tempat Terverifikasi dengan jenis, koordinat, zona waktu, dan referensi Commons", async () => {
    await runImport([
      mosque(
        101,
        { lng: 106.8013, lat: -6.2355 },
        { name: "Masjid Agung Al-Azhar", wikimedia_commons: "File:Masjid Al-Azhar Jakarta.jpg" },
      ),
    ]);

    const place = await t.anonymous().place.fromOsm({ type: "node", id: 101 });

    expect(place).toMatchObject({
      name: "Masjid Agung Al-Azhar",
      kind: "mosque",
      location: { lng: 106.8013, lat: -6.2355 },
      timeZone: "WIB",
      status: "verified",
      commonsRef: "File:Masjid Al-Azhar Jakarta.jpg",
      osm: { type: "node", id: 101 },
    });
  });

  it.each([
    ["Mushola Al-Ikhlas", "musalla"],
    ["MUSHOLLA NURUL HUDA", "musalla"],
    ["Musala Baitussalam", "musalla"],
    ["Surau Gadang", "musalla"],
    ["Langgar Kidul", "musalla"],
    ["Masjid Raya Bandung", "mosque"],
    ["Al-Furqon", "mosque"],
  ])("menebak jenis dari nama %s", async (name, kind) => {
    await runImport([mosque(201, { lng: 107.6069, lat: -6.9218 }, { name })]);

    const place = await t.anonymous().place.fromOsm({ type: "node", id: 201 });

    expect(place.kind).toBe(kind);
  });

  it("menurunkan zona waktu dari koordinat, mengikuti batas provinsi", async () => {
    await runImport([
      mosque(301, { lng: 119.4327, lat: -5.1477 }, { name: "Masjid Raya Makassar" }),
      mosque(302, { lng: 140.7052, lat: -2.5337 }, { name: "Masjid Raya Baiturrahim" }),
      mosque(303, { lng: 115.2167, lat: -8.65 }, { name: "Masjid Raya An-Nur Denpasar" }),
      mosque(304, { lng: 113.9213, lat: -2.2161 }, { name: "Masjid Raya Darussalam" }),
    ]);

    expect((await nodeOsm(301)).timeZone).toBe("WITA");
    expect((await nodeOsm(302)).timeZone).toBe("WIT");
    // Bali (~115° BT) WITA, sedangkan Kalimantan Tengah (~114° BT) WIB.
    expect((await nodeOsm(303)).timeZone).toBe("WITA");
    expect((await nodeOsm(304)).timeZone).toBe("WIB");
  });

  it("melewati fitur di luar Indonesia yang ikut terbawa ekstrak Geofabrik", async () => {
    const result = await runImport([
      mosque(351, { lng: 125.5602, lat: -8.5498 }, { name: "Mesquita An-Nur" }), // Dili
      mosque(352, { lng: 116.0724, lat: 5.9804 }, { name: "Masjid Bandaraya" }), // Kota Kinabalu
      mosque(353, { lng: 103.8591, lat: 1.3023 }, { name: "Masjid Sultan" }), // Singapura
      mosque(354, { lng: 104.0305, lat: 1.1301 }, { name: "Masjid Raya Batam" }),
    ]);

    expect(result).toMatchObject({ created: 1, skipped: 3 });
    expect((await nodeOsm(354)).timeZone).toBe("WIB");
    await expect(nodeOsm(351)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("impor ulang memperbarui Tempat yang sama berdasarkan id OSM, tanpa duplikat", async () => {
    const oldLocation = { lng: 106.8, lat: -6.2 };
    const newLocation = { lng: 106.8005, lat: -6.2003 };
    const first = await runImport([
      mosque(401, oldLocation, { name: "Masjid Al-Ikhlas" }),
      mosque(401, { lng: 106.81, lat: -6.21 }, { name: "Masjid At-Taqwa" }, "way"),
    ]);
    const start = await t.anonymous().place.fromOsm({ type: "node", id: 401 });

    t.clock.advance(30 * 24 * 60 * 60_000);
    const second = await runImport([
      mosque(401, newLocation, { name: "Masjid Jami Al-Ikhlas" }),
      mosque(401, { lng: 106.81, lat: -6.21 }, { name: "Masjid At-Taqwa" }, "way"),
    ]);

    expect(first).toMatchObject({ created: 2, updated: 0 });
    expect(second).toMatchObject({ created: 0, updated: 2 });
    const node = await t.anonymous().place.fromOsm({ type: "node", id: 401 });
    expect(node).toMatchObject({
      id: start.id,
      name: "Masjid Jami Al-Ikhlas",
      location: newLocation,
    });
    expect(await t.anonymous().place.detail({ id: start.id })).toMatchObject(node);
    const way = await t.anonymous().place.fromOsm({ type: "way", id: 401 });
    expect(way.id).not.toBe(start.id);
  });

  it("menyembunyikan Tempat yang hilang dari OSM, dan menampilkannya lagi bila kembali", async () => {
    const unchanged = mosque(501, { lng: 106.8, lat: -6.2 }, { name: "Masjid Tetap" });
    const missing = mosque(502, { lng: 106.9, lat: -6.3 }, { name: "Masjid Hilang" });
    await runImport([unchanged, missing]);
    const { id } = await t.anonymous().place.fromOsm({ type: "node", id: 502 });
    // Tempat usulan jamaah (bukan dari OSM) tidak terpengaruh impor.
    const [proposal] = await t.db
      .insert(placesTable)
      .values({
        kind: "building",
        name: "Aula Kampus",
        location: { x: 107.61, y: -6.89 },
        timeZone: "WIB",
      })
      .returning();

    t.clock.advance(30 * 24 * 60 * 60_000);
    const result = await runImport([unchanged]);

    expect(result.hidden).toBe(1);
    await expect(t.anonymous().place.detail({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(t.anonymous().place.fromOsm({ type: "node", id: 502 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await t.anonymous().place.fromOsm({ type: "node", id: 501 })).toMatchObject({
      name: "Masjid Tetap",
    });
    expect(await t.anonymous().place.detail({ id: proposal!.id })).toMatchObject({
      name: "Aula Kampus",
    });

    t.clock.advance(30 * 24 * 60 * 60_000);
    await runImport([unchanged, missing]);

    expect(await t.anonymous().place.detail({ id })).toMatchObject({ name: "Masjid Hilang" });
  });

  it("tidak menimpa kolom yang sudah dikoreksi Pengguna", async () => {
    await runImport([mosque(601, { lng: 106.8, lat: -6.2 }, { name: "Masjid Nurul Iman" })]);
    const { id } = await t.anonymous().place.fromOsm({ type: "node", id: 601 });
    // Belum ada prosedur Usulan Edit (tiket #13), jadi koreksinya ditanam langsung.
    await t.db
      .update(placesTable)
      .set({ name: "Musholla Nurul Iman", kind: "musalla", correctedFields: ["name", "kind"] })
      .where(eq(placesTable.id, id));

    t.clock.advance(30 * 24 * 60 * 60_000);
    await runImport([
      mosque(
        601,
        { lng: 106.8002, lat: -6.2001 },
        { name: "Masjid Jami Nurul Iman", wikimedia_commons: "Category:Masjid Nurul Iman" },
      ),
    ]);

    expect(await t.anonymous().place.detail({ id })).toMatchObject({
      name: "Musholla Nurul Iman",
      kind: "musalla",
      location: { lng: 106.8002, lat: -6.2001 },
      commonsRef: "Category:Masjid Nurul Iman",
    });
  });

  it("melewati fitur yang bukan tempat ibadah muslim", async () => {
    const church: OsmFeature = {
      type: "node",
      id: 701,
      location: { lng: 106.83, lat: -6.17 },
      tags: { amenity: "place_of_worship", religion: "christian", name: "Gereja Katedral" },
    };
    const school: OsmFeature = {
      type: "node",
      id: 702,
      location: { lng: 106.83, lat: -6.18 },
      tags: { amenity: "school", religion: "muslim", name: "Madrasah Al-Hikmah" },
    };

    const result = await runImport([church, school, mosque(703, { lng: 106.84, lat: -6.18 })]);

    expect(result).toMatchObject({ created: 1, skipped: 2 });
    await expect(t.anonymous().place.fromOsm({ type: "node", id: 701 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("menyusun alamat dari tag addr:*", async () => {
    await runImport([
      mosque(
        801,
        { lng: 106.8013, lat: -6.2355 },
        {
          name: "Masjid Agung Al-Azhar",
          "addr:street": "Jalan Sisingamangaraja",
          "addr:housenumber": "1",
          "addr:city": "Jakarta Selatan",
        },
      ),
      mosque(
        802,
        { lng: 107.6069, lat: -6.9218 },
        { name: "Masjid Raya Bandung", "addr:full": "Jl. Dalem Kaum No.14, Bandung" },
      ),
      mosque(803, { lng: 107.61, lat: -6.92 }, { name: "Masjid Tanpa Alamat" }),
    ]);

    expect((await nodeOsm(801)).address).toBe("Jalan Sisingamangaraja No. 1, Jakarta Selatan");
    expect((await nodeOsm(802)).address).toBe("Jl. Dalem Kaum No.14, Bandung");
    expect((await nodeOsm(803)).address).toBeNull();
  });

  it("memberi nama sesuai jenis bila fitur OSM tidak bernama", async () => {
    await runImport([mosque(901, { lng: 106.8, lat: -6.2 })]);

    expect(await t.anonymous().place.fromOsm({ type: "node", id: 901 })).toMatchObject({
      name: "Masjid",
      kind: "mosque",
    });
  });

  it("mencatat atribusi ODbL beserta waktu impor terakhir untuk ditampilkan di peta", async () => {
    const initialAttribution = await t.anonymous().osm.attribution();
    expect(initialAttribution).toEqual({
      text: "© OpenStreetMap contributors",
      license: "ODbL 1.0",
      url: "https://www.openstreetmap.org/copyright",
      importedAt: null,
    });

    await runImport([mosque(1001, { lng: 106.8, lat: -6.2 })]);
    t.clock.set("2027-01-15T02:00:00+07:00");
    await runImport([mosque(1001, { lng: 106.8, lat: -6.2 })]);

    expect(await t.anonymous().osm.attribution()).toMatchObject({
      importedAt: "2027-01-14T19:00:00.000Z",
    });
  });

  it("Tempat yang disembunyikan tidak tampil di peta, termasuk dalam cluster", async () => {
    const unchanged = mosque(551, { lng: 106.8313, lat: -6.1702 }, { name: "Masjid Tetap" });
    const missing = mosque(552, { lng: 106.8317, lat: -6.1868 }, { name: "Masjid Hilang" });
    await runImport([unchanged, missing]);
    t.clock.advance(24 * 60 * 60_000);
    await runImport([unchanged]);

    const bounds = { west: 106.8, south: -6.2, east: 106.85, north: -6.15 };
    const near = await t.anonymous().map.place({ bounds, zoom: 15 });
    const far = await t.anonymous().map.place({ bounds, zoom: 5 });

    expect(near.places.map((p) => p.name)).toEqual(["Masjid Tetap"]);
    expect(far).toMatchObject({ clusters: [], places: [{ name: "Masjid Tetap" }] });
  });

  it("impor sebagian (ekstrak satu pulau) tidak menyembunyikan Tempat di luar ekstrak itu", async () => {
    const inJava = mosque(1101, { lng: 106.8, lat: -6.2 }, { name: "Masjid di Jawa" });
    const inSulawesi = mosque(1102, { lng: 119.43, lat: -5.15 }, { name: "Masjid di Sulawesi" });
    await runImport([inJava, inSulawesi]);

    t.clock.advance(24 * 60 * 60_000);
    const result = await importOsmPlaces(t.db, [inJava], {
      now: t.clock.now(),
      source: "java-latest.osm.pbf",
      hideMissing: false,
    });

    expect(result.hidden).toBe(0);
    expect(await t.anonymous().place.fromOsm({ type: "node", id: 1102 })).toMatchObject({
      name: "Masjid di Sulawesi",
    });
  });

  it("fitur yang sama dua kali dalam satu impor menjadi satu Tempat", async () => {
    const result = await runImport([
      mosque(1201, { lng: 106.8, lat: -6.2 }, { name: "Masjid Ganda" }, "way"),
      mosque(1201, { lng: 106.8001, lat: -6.2001 }, { name: "Masjid Ganda" }, "way"),
    ]);

    expect(result).toMatchObject({ created: 1, updated: 0 });
    expect(await t.anonymous().place.fromOsm({ type: "way", id: 1201 })).toMatchObject({
      location: { lng: 106.8, lat: -6.2 },
    });
  });

  it("tidak menyembunyikan Tempat yang hilang dari OSM bila punya Kajian", async () => {
    const withLecture = mosque(1301, { lng: 106.8, lat: -6.2 }, { name: "Masjid Ada Kajian" });
    const rejectedLecture = mosque(1302, { lng: 106.81, lat: -6.21 }, { name: "Masjid Ditolak" });
    const others = mosque(1303, { lng: 106.82, lat: -6.22 }, { name: "Masjid Lain" });
    await runImport([withLecture, rejectedLecture, others]);
    const { id } = await nodeOsm(1301);
    await seedLecture(t.db, { placeId: id, status: "proposed" });
    await seedLecture(t.db, { placeId: (await nodeOsm(1302)).id, status: "rejected" });

    t.clock.advance(30 * 24 * 60 * 60_000);
    const result = await runImport([others]);

    expect(result.hidden).toBe(1);
    expect(await t.anonymous().place.detail({ id })).toMatchObject({ name: "Masjid Ada Kajian" });
    // Kajian Ditolak bukan alasan untuk tetap menampilkan Tempat.
    await expect(nodeOsm(1302)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

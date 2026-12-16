import { describe, expect, it } from "vitest";

import { fakeUser } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/tanam.ts";
import { createTestUser } from "./support/test-user.ts";

const JAKARTA = { lng: 106.8313, lat: -6.1702 };
const BANDUNG = { lng: 107.6098, lat: -6.9218 };
const DEPOK = { lng: 106.8186, lat: -6.4025 };

const point = (l: { lng: number; lat: number }) => ({ x: l.lng, y: l.lat });

describe("cari.tempat: kotak pencarian peta", () => {
  const t = useSeam1();

  it("menemukan Tempat walau namanya salah ketik, lengkap dengan jarak dari tengah peta", async () => {
    const istiqlal = await seedPlace(t.db, {
      name: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma",
      location: { x: 106.8313, y: -6.1702 },
      osmType: "way",
      osmId: 32_581_917,
    });
    await seedPlace(t.db, { name: "Masjid Cut Meutia" });

    const result = await t.anonymous().search.place({ q: "istiklal", center: JAKARTA });

    expect(result).toEqual([
      {
        id: istiqlal.id,
        kind: "mosque",
        name: "Masjid Istiqlal",
        address: "Jl. Taman Wijaya Kusuma",
        location: { lng: 106.8313, lat: -6.1702 },
        status: "verified",
        distanceMeters: 0,
        osm: { type: "way", id: 32_581_917 },
      },
    ]);
  });

  it("tetap menemukan Tempat walau teksnya ditambah nama kota", async () => {
    const nurulIkhwan = await seedPlace(t.db, { name: "Masjid Jami Nurul Ikhwan" });
    await seedPlace(t.db, { name: "Masjid Raya Depok" });

    const result = await t
      .anonymous()
      .search.place({ q: "masjid jami nurul ikhwan depok", center: JAKARTA });

    expect(result[0]?.id).toBe(nurulIkhwan.id);
  });

  it.each([
    ["Bandung", BANDUNG, "bandung", "jakarta"],
    ["Jakarta", JAKARTA, "jakarta", "bandung"],
  ] as const)(
    "dari dua Tempat yang sama cocoknya, yang dekat tengah peta di %s didahulukan",
    async (_, center, near, far) => {
      const id = {
        jakarta: (await seedPlace(t.db, { name: "Masjid Al-Ikhlas", location: point(JAKARTA) })).id,
        bandung: (await seedPlace(t.db, { name: "Masjid Al-Ikhlas", location: point(BANDUNG) })).id,
      };

      const result = await t.anonymous().search.place({ q: "al ikhlas", center });

      expect(result.map((x) => x.id)).toEqual([id[near], id[far]]);
      // Jakarta–Bandung sekitar 120 km dalam garis lurus.
      expect(result.map((x) => Math.round(x.distanceMeters / 1000))).toEqual([0, 120]);
    },
  );

  it("paling banyak 3 hasil", async () => {
    for (const location of [JAKARTA, DEPOK, BANDUNG, { lng: 110.4, lat: -7 }]) {
      await seedPlace(t.db, { name: "Masjid Al-Ikhlas", location: point(location) });
    }

    const result = await t.anonymous().search.place({ q: "al ikhlas", center: JAKARTA });

    expect(result).toHaveLength(3);
  });

  it.each(["", "  ", "al", " al  "])("menolak teks kurang dari 3 karakter: %j", async (q) => {
    await expect(t.anonymous().search.place({ q, center: JAKARTA })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});

describe("cari.tempat: aturan tampil dan referensi OSM", () => {
  const t = useSeam1();

  it("Usulan ikut muncul; Ditolak, tersembunyi, dan Usulan akun Ditahan tidak", async () => {
    const onHold = fakeUser({ onHold: true });
    const regular = fakeUser();
    await createTestUser(t.db, onHold);
    await createTestUser(t.db, regular);

    const verified = await seedPlace(t.db, { name: "Masjid Nurul Iman" });
    const proposal = await seedPlace(t.db, {
      name: "Masjid Nurul Fikri",
      status: "proposed",
      proposerId: regular.id,
    });
    await seedPlace(t.db, { name: "Masjid Nurul Huda", status: "rejected" });
    await seedPlace(t.db, { name: "Masjid Nurul Hikmah", hidden: true });
    await seedPlace(t.db, {
      name: "Masjid Nurul Falah",
      status: "proposed",
      proposerId: onHold.id,
    });

    const result = await t.anonymous().search.place({ q: "nurul", center: JAKARTA });

    expect(result.map((x) => ({ id: x.id, status: x.status }))).toEqual(
      expect.arrayContaining([
        { id: verified.id, status: "verified" },
        { id: proposal.id, status: "proposed" },
      ]),
    );
    expect(result).toHaveLength(2);
  });

  it("referensi OSM terisi untuk Tempat impor dan null untuk Usulan jamaah", async () => {
    const proposer = fakeUser();
    await createTestUser(t.db, proposer);
    const runImport = await seedPlace(t.db, {
      name: "Masjid Baitul Makmur",
      osmType: "node",
      osmId: 4_201_337_001,
    });
    const community = await seedPlace(t.db, {
      name: "Musholla Baitul Makmur",
      kind: "musalla",
      status: "proposed",
      proposerId: proposer.id,
      location: point(DEPOK),
    });

    const result = await t.anonymous().search.place({ q: "baitul makmur", center: JAKARTA });

    expect(result.map((x) => ({ id: x.id, osm: x.osm }))).toEqual([
      { id: runImport.id, osm: { type: "node", id: 4_201_337_001 } },
      { id: community.id, osm: null },
    ]);
  });
});

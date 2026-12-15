import { describe, expect, it } from "vitest";

import { fakePengguna } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";
import { createTestUser } from "./support/test-user.ts";

const JAKARTA = { lng: 106.8313, lat: -6.1702 };
const BANDUNG = { lng: 107.6098, lat: -6.9218 };
const DEPOK = { lng: 106.8186, lat: -6.4025 };

const titik = (l: { lng: number; lat: number }) => ({ x: l.lng, y: l.lat });

describe("cari.tempat: kotak pencarian peta", () => {
  const t = useSeam1();

  it("menemukan Tempat walau namanya salah ketik, lengkap dengan jarak dari tengah peta", async () => {
    const istiqlal = await tanamTempat(t.db, {
      nama: "Masjid Istiqlal",
      alamat: "Jl. Taman Wijaya Kusuma",
      lokasi: { x: 106.8313, y: -6.1702 },
      osmTipe: "way",
      osmId: 32_581_917,
    });
    await tanamTempat(t.db, { nama: "Masjid Cut Meutia" });

    const hasil = await t.anonim().cari.tempat({ q: "istiklal", tengah: JAKARTA });

    expect(hasil).toEqual([
      {
        id: istiqlal.id,
        jenis: "masjid",
        nama: "Masjid Istiqlal",
        alamat: "Jl. Taman Wijaya Kusuma",
        lokasi: { lng: 106.8313, lat: -6.1702 },
        status: "terverifikasi",
        jarakMeter: 0,
        osm: { tipe: "way", id: 32_581_917 },
      },
    ]);
  });

  it("tetap menemukan Tempat walau teksnya ditambah nama kota", async () => {
    const nurulIkhwan = await tanamTempat(t.db, { nama: "Masjid Jami Nurul Ikhwan" });
    await tanamTempat(t.db, { nama: "Masjid Raya Depok" });

    const hasil = await t
      .anonim()
      .cari.tempat({ q: "masjid jami nurul ikhwan depok", tengah: JAKARTA });

    expect(hasil[0]?.id).toBe(nurulIkhwan.id);
  });

  it.each([
    ["Bandung", BANDUNG, "bandung", "jakarta"],
    ["Jakarta", JAKARTA, "jakarta", "bandung"],
  ] as const)(
    "dari dua Tempat yang sama cocoknya, yang dekat tengah peta di %s didahulukan",
    async (_, tengah, dekat, jauh) => {
      const id = {
        jakarta: (await tanamTempat(t.db, { nama: "Masjid Al-Ikhlas", lokasi: titik(JAKARTA) })).id,
        bandung: (await tanamTempat(t.db, { nama: "Masjid Al-Ikhlas", lokasi: titik(BANDUNG) })).id,
      };

      const hasil = await t.anonim().cari.tempat({ q: "al ikhlas", tengah });

      expect(hasil.map((x) => x.id)).toEqual([id[dekat], id[jauh]]);
      // Jakarta–Bandung sekitar 120 km dalam garis lurus.
      expect(hasil.map((x) => Math.round(x.jarakMeter / 1000))).toEqual([0, 120]);
    },
  );

  it("paling banyak 3 hasil", async () => {
    for (const lokasi of [JAKARTA, DEPOK, BANDUNG, { lng: 110.4, lat: -7 }]) {
      await tanamTempat(t.db, { nama: "Masjid Al-Ikhlas", lokasi: titik(lokasi) });
    }

    const hasil = await t.anonim().cari.tempat({ q: "al ikhlas", tengah: JAKARTA });

    expect(hasil).toHaveLength(3);
  });

  it.each(["", "  ", "al", " al  "])("menolak teks kurang dari 3 karakter: %j", async (q) => {
    await expect(t.anonim().cari.tempat({ q, tengah: JAKARTA })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});

describe("cari.tempat: aturan tampil dan referensi OSM", () => {
  const t = useSeam1();

  it("Usulan ikut muncul; Ditolak, tersembunyi, dan Usulan akun Ditahan tidak", async () => {
    const ditahan = fakePengguna({ ditahan: true });
    const biasa = fakePengguna();
    await createTestUser(t.db, ditahan);
    await createTestUser(t.db, biasa);

    const terverifikasi = await tanamTempat(t.db, { nama: "Masjid Nurul Iman" });
    const usulan = await tanamTempat(t.db, {
      nama: "Masjid Nurul Fikri",
      status: "usulan",
      pengusulId: biasa.id,
    });
    await tanamTempat(t.db, { nama: "Masjid Nurul Huda", status: "ditolak" });
    await tanamTempat(t.db, { nama: "Masjid Nurul Hikmah", tersembunyi: true });
    await tanamTempat(t.db, {
      nama: "Masjid Nurul Falah",
      status: "usulan",
      pengusulId: ditahan.id,
    });

    const hasil = await t.anonim().cari.tempat({ q: "nurul", tengah: JAKARTA });

    expect(hasil.map((x) => ({ id: x.id, status: x.status }))).toEqual(
      expect.arrayContaining([
        { id: terverifikasi.id, status: "terverifikasi" },
        { id: usulan.id, status: "usulan" },
      ]),
    );
    expect(hasil).toHaveLength(2);
  });

  it("referensi OSM terisi untuk Tempat impor dan null untuk Usulan jamaah", async () => {
    const pengusul = fakePengguna();
    await createTestUser(t.db, pengusul);
    const impor = await tanamTempat(t.db, {
      nama: "Masjid Baitul Makmur",
      osmTipe: "node",
      osmId: 4_201_337_001,
    });
    const jamaah = await tanamTempat(t.db, {
      nama: "Musholla Baitul Makmur",
      jenis: "musholla",
      status: "usulan",
      pengusulId: pengusul.id,
      lokasi: titik(DEPOK),
    });

    const hasil = await t.anonim().cari.tempat({ q: "baitul makmur", tengah: JAKARTA });

    expect(hasil.map((x) => ({ id: x.id, osm: x.osm }))).toEqual([
      { id: impor.id, osm: { tipe: "node", id: 4_201_337_001 } },
      { id: jamaah.id, osm: null },
    ]);
  });
});

import { tempat as tabelTempat } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { imporTempatOsm, type FiturOsm } from "../src/osm/impor.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian } from "./support/tanam.ts";

function masjid(
  id: number,
  lokasi: FiturOsm["lokasi"],
  tags: Record<string, string> = {},
  tipe: FiturOsm["tipe"] = "node",
): FiturOsm {
  return {
    tipe,
    id,
    lokasi,
    tags: { amenity: "place_of_worship", religion: "muslim", ...tags },
  };
}

describe("impor OSM", () => {
  const t = useSeam1();

  const impor = (fitur: FiturOsm[]) =>
    imporTempatOsm(t.db, fitur, { waktu: t.clock.now(), sumber: "contoh" });
  const nodeOsm = (id: number) => t.anonim().tempat.dariOsm({ tipe: "node", id });

  it("menjadikan fitur OSM Tempat Terverifikasi dengan jenis, koordinat, zona waktu, dan referensi Commons", async () => {
    await impor([
      masjid(
        101,
        { lng: 106.8013, lat: -6.2355 },
        { name: "Masjid Agung Al-Azhar", wikimedia_commons: "File:Masjid Al-Azhar Jakarta.jpg" },
      ),
    ]);

    const tempat = await t.anonim().tempat.dariOsm({ tipe: "node", id: 101 });

    expect(tempat).toMatchObject({
      nama: "Masjid Agung Al-Azhar",
      jenis: "masjid",
      lokasi: { lng: 106.8013, lat: -6.2355 },
      zonaWaktu: "WIB",
      status: "terverifikasi",
      referensiCommons: "File:Masjid Al-Azhar Jakarta.jpg",
      osm: { tipe: "node", id: 101 },
    });
  });

  it.each([
    ["Mushola Al-Ikhlas", "musholla"],
    ["MUSHOLLA NURUL HUDA", "musholla"],
    ["Musala Baitussalam", "musholla"],
    ["Surau Gadang", "musholla"],
    ["Langgar Kidul", "musholla"],
    ["Masjid Raya Bandung", "masjid"],
    ["Al-Furqon", "masjid"],
  ])("menebak jenis dari nama %s", async (nama, jenis) => {
    await impor([masjid(201, { lng: 107.6069, lat: -6.9218 }, { name: nama })]);

    const tempat = await t.anonim().tempat.dariOsm({ tipe: "node", id: 201 });

    expect(tempat.jenis).toBe(jenis);
  });

  it("menurunkan zona waktu dari koordinat, mengikuti batas provinsi", async () => {
    await impor([
      masjid(301, { lng: 119.4327, lat: -5.1477 }, { name: "Masjid Raya Makassar" }),
      masjid(302, { lng: 140.7052, lat: -2.5337 }, { name: "Masjid Raya Baiturrahim" }),
      masjid(303, { lng: 115.2167, lat: -8.65 }, { name: "Masjid Raya An-Nur Denpasar" }),
      masjid(304, { lng: 113.9213, lat: -2.2161 }, { name: "Masjid Raya Darussalam" }),
    ]);

    expect((await nodeOsm(301)).zonaWaktu).toBe("WITA");
    expect((await nodeOsm(302)).zonaWaktu).toBe("WIT");
    // Bali (~115° BT) WITA, sedangkan Kalimantan Tengah (~114° BT) WIB.
    expect((await nodeOsm(303)).zonaWaktu).toBe("WITA");
    expect((await nodeOsm(304)).zonaWaktu).toBe("WIB");
  });

  it("melewati fitur di luar Indonesia yang ikut terbawa ekstrak Geofabrik", async () => {
    const hasil = await impor([
      masjid(351, { lng: 125.5602, lat: -8.5498 }, { name: "Mesquita An-Nur" }), // Dili
      masjid(352, { lng: 116.0724, lat: 5.9804 }, { name: "Masjid Bandaraya" }), // Kota Kinabalu
      masjid(353, { lng: 103.8591, lat: 1.3023 }, { name: "Masjid Sultan" }), // Singapura
      masjid(354, { lng: 104.0305, lat: 1.1301 }, { name: "Masjid Raya Batam" }),
    ]);

    expect(hasil).toMatchObject({ dibuat: 1, dilewati: 3 });
    expect((await nodeOsm(354)).zonaWaktu).toBe("WIB");
    await expect(nodeOsm(351)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("impor ulang memperbarui Tempat yang sama berdasarkan id OSM, tanpa duplikat", async () => {
    const lokasiLama = { lng: 106.8, lat: -6.2 };
    const lokasiBaru = { lng: 106.8005, lat: -6.2003 };
    const pertama = await impor([
      masjid(401, lokasiLama, { name: "Masjid Al-Ikhlas" }),
      masjid(401, { lng: 106.81, lat: -6.21 }, { name: "Masjid At-Taqwa" }, "way"),
    ]);
    const awal = await t.anonim().tempat.dariOsm({ tipe: "node", id: 401 });

    t.clock.advance(30 * 24 * 60 * 60_000);
    const kedua = await impor([
      masjid(401, lokasiBaru, { name: "Masjid Jami Al-Ikhlas" }),
      masjid(401, { lng: 106.81, lat: -6.21 }, { name: "Masjid At-Taqwa" }, "way"),
    ]);

    expect(pertama).toMatchObject({ dibuat: 2, diperbarui: 0 });
    expect(kedua).toMatchObject({ dibuat: 0, diperbarui: 2 });
    const node = await t.anonim().tempat.dariOsm({ tipe: "node", id: 401 });
    expect(node).toMatchObject({ id: awal.id, nama: "Masjid Jami Al-Ikhlas", lokasi: lokasiBaru });
    expect(await t.anonim().tempat.detail({ id: awal.id })).toMatchObject(node);
    const way = await t.anonim().tempat.dariOsm({ tipe: "way", id: 401 });
    expect(way.id).not.toBe(awal.id);
  });

  it("menyembunyikan Tempat yang hilang dari OSM, dan menampilkannya lagi bila kembali", async () => {
    const tetap = masjid(501, { lng: 106.8, lat: -6.2 }, { name: "Masjid Tetap" });
    const hilang = masjid(502, { lng: 106.9, lat: -6.3 }, { name: "Masjid Hilang" });
    await impor([tetap, hilang]);
    const { id } = await t.anonim().tempat.dariOsm({ tipe: "node", id: 502 });
    // Tempat usulan jamaah (bukan dari OSM) tidak terpengaruh impor.
    const [usulan] = await t.db
      .insert(tabelTempat)
      .values({
        jenis: "gedung",
        nama: "Aula Kampus",
        lokasi: { x: 107.61, y: -6.89 },
        zonaWaktu: "WIB",
      })
      .returning();

    t.clock.advance(30 * 24 * 60 * 60_000);
    const hasil = await impor([tetap]);

    expect(hasil.disembunyikan).toBe(1);
    await expect(t.anonim().tempat.detail({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(t.anonim().tempat.dariOsm({ tipe: "node", id: 502 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await t.anonim().tempat.dariOsm({ tipe: "node", id: 501 })).toMatchObject({
      nama: "Masjid Tetap",
    });
    expect(await t.anonim().tempat.detail({ id: usulan!.id })).toMatchObject({
      nama: "Aula Kampus",
    });

    t.clock.advance(30 * 24 * 60 * 60_000);
    await impor([tetap, hilang]);

    expect(await t.anonim().tempat.detail({ id })).toMatchObject({ nama: "Masjid Hilang" });
  });

  it("tidak menimpa kolom yang sudah dikoreksi Pengguna", async () => {
    await impor([masjid(601, { lng: 106.8, lat: -6.2 }, { name: "Masjid Nurul Iman" })]);
    const { id } = await t.anonim().tempat.dariOsm({ tipe: "node", id: 601 });
    // Belum ada prosedur Usulan Edit (tiket #13), jadi koreksinya ditanam langsung.
    await t.db
      .update(tabelTempat)
      .set({ nama: "Musholla Nurul Iman", jenis: "musholla", kolomDikoreksi: ["nama", "jenis"] })
      .where(eq(tabelTempat.id, id));

    t.clock.advance(30 * 24 * 60 * 60_000);
    await impor([
      masjid(
        601,
        { lng: 106.8002, lat: -6.2001 },
        { name: "Masjid Jami Nurul Iman", wikimedia_commons: "Category:Masjid Nurul Iman" },
      ),
    ]);

    expect(await t.anonim().tempat.detail({ id })).toMatchObject({
      nama: "Musholla Nurul Iman",
      jenis: "musholla",
      lokasi: { lng: 106.8002, lat: -6.2001 },
      referensiCommons: "Category:Masjid Nurul Iman",
    });
  });

  it("melewati fitur yang bukan tempat ibadah muslim", async () => {
    const gereja: FiturOsm = {
      tipe: "node",
      id: 701,
      lokasi: { lng: 106.83, lat: -6.17 },
      tags: { amenity: "place_of_worship", religion: "christian", name: "Gereja Katedral" },
    };
    const sekolah: FiturOsm = {
      tipe: "node",
      id: 702,
      lokasi: { lng: 106.83, lat: -6.18 },
      tags: { amenity: "school", religion: "muslim", name: "Madrasah Al-Hikmah" },
    };

    const hasil = await impor([gereja, sekolah, masjid(703, { lng: 106.84, lat: -6.18 })]);

    expect(hasil).toMatchObject({ dibuat: 1, dilewati: 2 });
    await expect(t.anonim().tempat.dariOsm({ tipe: "node", id: 701 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("menyusun alamat dari tag addr:*", async () => {
    await impor([
      masjid(
        801,
        { lng: 106.8013, lat: -6.2355 },
        {
          name: "Masjid Agung Al-Azhar",
          "addr:street": "Jalan Sisingamangaraja",
          "addr:housenumber": "1",
          "addr:city": "Jakarta Selatan",
        },
      ),
      masjid(
        802,
        { lng: 107.6069, lat: -6.9218 },
        { name: "Masjid Raya Bandung", "addr:full": "Jl. Dalem Kaum No.14, Bandung" },
      ),
      masjid(803, { lng: 107.61, lat: -6.92 }, { name: "Masjid Tanpa Alamat" }),
    ]);

    expect((await nodeOsm(801)).alamat).toBe("Jalan Sisingamangaraja No. 1, Jakarta Selatan");
    expect((await nodeOsm(802)).alamat).toBe("Jl. Dalem Kaum No.14, Bandung");
    expect((await nodeOsm(803)).alamat).toBeNull();
  });

  it("memberi nama sesuai jenis bila fitur OSM tidak bernama", async () => {
    await impor([masjid(901, { lng: 106.8, lat: -6.2 })]);

    expect(await t.anonim().tempat.dariOsm({ tipe: "node", id: 901 })).toMatchObject({
      nama: "Masjid",
      jenis: "masjid",
    });
  });

  it("mencatat atribusi ODbL beserta waktu impor terakhir untuk ditampilkan di peta", async () => {
    const atribusiAwal = await t.anonim().osm.atribusi();
    expect(atribusiAwal).toEqual({
      teks: "© OpenStreetMap contributors",
      lisensi: "ODbL 1.0",
      url: "https://www.openstreetmap.org/copyright",
      diimporPada: null,
    });

    await impor([masjid(1001, { lng: 106.8, lat: -6.2 })]);
    t.clock.set("2027-01-15T02:00:00+07:00");
    await impor([masjid(1001, { lng: 106.8, lat: -6.2 })]);

    expect(await t.anonim().osm.atribusi()).toMatchObject({
      diimporPada: "2027-01-14T19:00:00.000Z",
    });
  });

  it("Tempat yang disembunyikan tidak tampil di peta, termasuk dalam cluster", async () => {
    const tetap = masjid(551, { lng: 106.8313, lat: -6.1702 }, { name: "Masjid Tetap" });
    const hilang = masjid(552, { lng: 106.8317, lat: -6.1868 }, { name: "Masjid Hilang" });
    await impor([tetap, hilang]);
    t.clock.advance(24 * 60 * 60_000);
    await impor([tetap]);

    const batas = { barat: 106.8, selatan: -6.2, timur: 106.85, utara: -6.15 };
    const dekat = await t.anonim().peta.tempat({ batas, zoom: 15 });
    const jauh = await t.anonim().peta.tempat({ batas, zoom: 5 });

    expect(dekat.tempat.map((p) => p.nama)).toEqual(["Masjid Tetap"]);
    expect(jauh).toMatchObject({ cluster: [], tempat: [{ nama: "Masjid Tetap" }] });
  });

  it("impor sebagian (ekstrak satu pulau) tidak menyembunyikan Tempat di luar ekstrak itu", async () => {
    const diJawa = masjid(1101, { lng: 106.8, lat: -6.2 }, { name: "Masjid di Jawa" });
    const diSulawesi = masjid(1102, { lng: 119.43, lat: -5.15 }, { name: "Masjid di Sulawesi" });
    await impor([diJawa, diSulawesi]);

    t.clock.advance(24 * 60 * 60_000);
    const hasil = await imporTempatOsm(t.db, [diJawa], {
      waktu: t.clock.now(),
      sumber: "java-latest.osm.pbf",
      sembunyikanYangHilang: false,
    });

    expect(hasil.disembunyikan).toBe(0);
    expect(await t.anonim().tempat.dariOsm({ tipe: "node", id: 1102 })).toMatchObject({
      nama: "Masjid di Sulawesi",
    });
  });

  it("fitur yang sama dua kali dalam satu impor menjadi satu Tempat", async () => {
    const hasil = await impor([
      masjid(1201, { lng: 106.8, lat: -6.2 }, { name: "Masjid Ganda" }, "way"),
      masjid(1201, { lng: 106.8001, lat: -6.2001 }, { name: "Masjid Ganda" }, "way"),
    ]);

    expect(hasil).toMatchObject({ dibuat: 1, diperbarui: 0 });
    expect(await t.anonim().tempat.dariOsm({ tipe: "way", id: 1201 })).toMatchObject({
      lokasi: { lng: 106.8, lat: -6.2 },
    });
  });

  it("tidak menyembunyikan Tempat yang hilang dari OSM bila punya Kajian", async () => {
    const berKajian = masjid(1301, { lng: 106.8, lat: -6.2 }, { name: "Masjid Ada Kajian" });
    const kajianDitolak = masjid(1302, { lng: 106.81, lat: -6.21 }, { name: "Masjid Ditolak" });
    const lainnya = masjid(1303, { lng: 106.82, lat: -6.22 }, { name: "Masjid Lain" });
    await impor([berKajian, kajianDitolak, lainnya]);
    const { id } = await nodeOsm(1301);
    await tanamKajian(t.db, { tempatId: id, status: "usulan" });
    await tanamKajian(t.db, { tempatId: (await nodeOsm(1302)).id, status: "ditolak" });

    t.clock.advance(30 * 24 * 60 * 60_000);
    const hasil = await impor([lainnya]);

    expect(hasil.disembunyikan).toBe(1);
    expect(await t.anonim().tempat.detail({ id })).toMatchObject({ nama: "Masjid Ada Kajian" });
    // Kajian Ditolak bukan alasan untuk tetap menampilkan Tempat.
    await expect(nodeOsm(1302)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

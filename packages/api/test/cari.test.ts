import { describe, expect, it } from "vitest";

import { fakePengguna } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamTempat } from "./support/tanam.ts";
import { createTestUser } from "./support/test-user.ts";

describe("cari.gabungan: Pemateri", () => {
  const t = useSeam1();

  it("menemukan Pemateri walau namanya salah ketik", async () => {
    const uah = await tanamPemateri(t.db, { name: "Adi Hidayat", honorific: "Ustadz" });
    await tanamPemateri(t.db, { name: "Khalid Basalamah", honorific: "Ustadz" });

    const hasil = await t.anonim().cari.gabungan({ q: "adi hidayt" });

    expect(hasil.pemateri.map((p) => p.id)).toEqual([uah.id]);
  });

  it("menerima kueri dua huruf, seperti yang dikirim tab Cari dan admin", async () => {
    const aa = await tanamPemateri(t.db, { name: "Abdullah Gymnastiar", aliases: ["AA"] });

    const hasil = await t.anonim().cari.gabungan({ q: "aa" });

    expect(hasil.pemateri.map((p) => p.id)).toEqual([aa.id]);
  });

  it.each(["UAH", "uah", "adi hidayat", "ustadz adi hidayat"])(
    "menemukan Pemateri lewat alias atau nama lengkap: %s",
    async (q) => {
      const uah = await tanamPemateri(t.db, {
        name: "Adi Hidayat",
        honorific: "Ustadz",
        aliases: ["UAH", "Ustadz Adi Hidayat"],
      });
      await tanamPemateri(t.db, { name: "Abdul Somad", honorific: "Ustadz", aliases: ["UAS"] });

      const hasil = await t.anonim().cari.gabungan({ q });

      expect(hasil.pemateri).toEqual([
        expect.objectContaining({
          id: uah.id,
          nama: "Adi Hidayat",
          alias: ["UAH", "Ustadz Adi Hidayat"],
        }),
      ]);
    },
  );
});

describe("cari.gabungan: hasil dikelompokkan per jenis", () => {
  const t = useSeam1();

  it("mengembalikan Tempat yang namanya cocok", async () => {
    const istiqlal = await tanamTempat(t.db, {
      name: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma",
      location: { x: 106.8313, y: -6.1702 },
    });
    await tanamTempat(t.db, { name: "Masjid Cut Meutia" });

    const hasil = await t.anonim().cari.gabungan({ q: "istiklal" });

    expect(hasil.tempat).toEqual([
      {
        id: istiqlal.id,
        jenis: "mosque",
        nama: "Masjid Istiqlal",
        alamat: "Jl. Taman Wijaya Kusuma",
        lokasi: { lng: 106.8313, lat: -6.1702 },
        status: "verified",
        jarakMeter: null,
      },
    ]);
    expect(hasil.pemateri).toEqual([]);
    expect(hasil.kajian).toEqual([]);
  });

  it("mengembalikan Kajian yang judul, tema, atau kitabnya cocok", async () => {
    const istiqlal = await tanamTempat(t.db, { name: "Masjid Istiqlal" });
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const riyadhus = await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      title: "Kajian Kitab Ba'da Maghrib",
      topic: "Riyadhus Shalihin",
      pemateri: [fauzan.id],
    });
    const tafsir = await tanamKajian(t.db, { tempatId: istiqlal.id, title: "Tafsir Juz 'Amma" });
    await tanamKajian(t.db, { tempatId: istiqlal.id, title: "Fiqih Shalat" });

    const hasil = await t.anonim().cari.gabungan({ q: "riyadus shalihin" });

    expect(hasil.kajian).toEqual([
      {
        id: riyadhus.id,
        judul: "Kajian Kitab Ba'da Maghrib",
        tema: "Riyadhus Shalihin",
        status: "verified",
        tempat: { id: istiqlal.id, nama: "Masjid Istiqlal" },
        pemateri: [
          {
            id: fauzan.id,
            nama: "Ahmad Fauzan",
            gelar: "Ustadz",
            gender: "male",
            status: "proposed",
          },
        ],
        jarakMeter: null,
      },
    ]);

    const lewatJudul = await t.anonim().cari.gabungan({ q: "tafsir" });
    expect(lewatJudul.kajian).toEqual([expect.objectContaining({ id: tafsir.id, pemateri: [] })]);
  });
});

describe("cari.gabungan: jarak", () => {
  const t = useSeam1();
  const JAKARTA = { lng: 106.8313, lat: -6.1702 };
  const BANDUNG = { lng: 107.6098, lat: -6.9218 };

  /** Tempat, Pemateri, dan Kajian yang namanya sama persis, di satu kota. */
  async function tanamKembar(lokasi: { lng: number; lat: number }) {
    const tempat = await tanamTempat(t.db, {
      name: "Masjid Al-Ikhlas",
      location: { x: lokasi.lng, y: lokasi.lat },
    });
    const pemateri = await tanamPemateri(t.db, { name: "Abdullah Hakim" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Kajian Ikhlas",
      pemateri: [pemateri.id],
    });
    return { tempat: tempat.id, pemateri: pemateri.id, kajian: kajian.id };
  }

  const tanamDuaKota = async () => ({
    jakarta: await tanamKembar(JAKARTA),
    bandung: await tanamKembar(BANDUNG),
  });

  it.each([
    ["Bandung", BANDUNG, "bandung", "jakarta"],
    ["Jakarta", JAKARTA, "jakarta", "bandung"],
  ] as const)(
    "mendahulukan hasil yang dekat dengan pencari di %s",
    async (_, lokasi, dekat, jauh) => {
      const id = await tanamDuaKota();
      const klien = t.anonim().cari;

      const tempat = await klien.gabungan({ q: "al ikhlas", lokasi });
      const pemateri = await klien.gabungan({ q: "abdullah hakim", lokasi });
      const kajian = await klien.gabungan({ q: "kajian ikhlas", lokasi });

      expect(tempat.tempat.map((x) => x.id)).toEqual([id[dekat].tempat, id[jauh].tempat]);
      expect(pemateri.pemateri.map((x) => x.id)).toEqual([id[dekat].pemateri, id[jauh].pemateri]);
      expect(kajian.kajian.map((x) => x.id)).toEqual([id[dekat].kajian, id[jauh].kajian]);
    },
  );

  it("menyertakan jarak ke Tempat bila lokasi pencari diketahui", async () => {
    await tanamDuaKota();

    const hasil = await t.anonim().cari.gabungan({ q: "al ikhlas", lokasi: JAKARTA });

    // Jakarta–Bandung sekitar 120 km dalam garis lurus.
    expect(hasil.tempat.map((x) => Math.round((x.jarakMeter ?? -1) / 1000))).toEqual([0, 120]);
  });
});

describe("cari.gabungan: data yang disembunyikan", () => {
  const t = useSeam1();

  it("tidak menampilkan Tempat Ditolak, Kajian Ditolak atau Berhenti, dan Kajian di Tempat Ditolak", async () => {
    const ditolak = await tanamTempat(t.db, { name: "Masjid Nurul Huda", status: "rejected" });
    const tampil = await tanamTempat(t.db, { name: "Masjid Nurul Iman" });
    await tanamKajian(t.db, { tempatId: ditolak.id, title: "Kajian Nurul" });
    await tanamKajian(t.db, { tempatId: tampil.id, title: "Kajian Nurul", status: "rejected" });
    await tanamKajian(t.db, { tempatId: tampil.id, title: "Kajian Nurul", status: "discontinued" });
    const usulan = await tanamKajian(t.db, {
      tempatId: tampil.id,
      title: "Kajian Nurul",
      status: "proposed",
    });

    const hasil = await t.anonim().cari.gabungan({ q: "nurul" });

    expect(hasil.tempat.map((x) => x.id)).toEqual([tampil.id]);
    expect(hasil.kajian.map((x) => x.id)).toEqual([usulan.id]);
  });

  it("tidak menampilkan Usulan milik akun Ditahan", async () => {
    const ditahan = fakePengguna({ ditahan: true });
    const biasa = fakePengguna();
    await createTestUser(t.db, ditahan);
    await createTestUser(t.db, biasa);
    const usulanDitahan = { status: "proposed", proposerId: ditahan.id } as const;

    const tempatDitahan = await tanamTempat(t.db, { name: "Masjid Nurul Falah", ...usulanDitahan });
    const tempatBiasa = await tanamTempat(t.db, {
      name: "Masjid Nurul Fikri",
      status: "proposed",
      proposerId: biasa.id,
    });
    await tanamKajian(t.db, { tempatId: tempatDitahan.id, title: "Kajian Nurul" });
    await tanamKajian(t.db, { tempatId: tempatBiasa.id, title: "Kajian Nurul", ...usulanDitahan });
    // Sudah Terverifikasi lewat Konfirmasi akun lain: tetap tampil.
    const kajianTerverifikasi = await tanamKajian(t.db, {
      tempatId: tempatBiasa.id,
      title: "Kajian Nurul",
      status: "verified",
      proposerId: ditahan.id,
    });
    await tanamPemateri(t.db, { name: "Nurul Hakim", ...usulanDitahan });
    const pemateriBiasa = await tanamPemateri(t.db, { name: "Nurul Hakimah", gender: "female" });

    const hasil = await t.anonim().cari.gabungan({ q: "nurul" });

    expect(hasil.tempat.map((x) => x.id)).toEqual([tempatBiasa.id]);
    expect(hasil.kajian.map((x) => x.id)).toEqual([kajianTerverifikasi.id]);
    expect(hasil.pemateri.map((x) => x.id)).toEqual([pemateriBiasa.id]);
  });
});

import { describe, expect, it } from "vitest";

import { fakePengguna } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";
import { createTestUser } from "./support/test-user.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, jadi pekannya Senin 14 s.d. Ahad 20 Des.

describe("pemateri.profil", () => {
  const t = useSeam1();

  it("menampilkan gelar, alias, link resmi, dan Sesi pekan ini di semua Tempat", async () => {
    const uah = await tanamPemateri(t.db, {
      nama: "Adi Hidayat",
      gelar: "Ustadz",
      alias: ["UAH"],
      link: ["https://www.youtube.com/@AdiHidayatOfficial"],
      status: "terverifikasi",
    });
    const istiqlal = await tanamTempat(t.db, { nama: "Masjid Istiqlal" });
    const makassar = await tanamTempat(t.db, {
      nama: "Masjid Al-Markaz Al-Islami",
      jenis: "masjid",
      lokasi: { x: 119.4269, y: -5.1347 },
      zonaWaktu: "WITA",
    });
    const tafsir = await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Tafsir Al-Qur'an",
      pola: { jenis: "mingguan", hari: ["kamis"] },
      waktu: { jenis: "jam", jam: "19:30" },
      pemateri: [uah.id],
    });
    const tabligh = await tanamKajian(t.db, {
      tempatId: makassar.id,
      judul: "Tabligh Akbar",
      pola: { jenis: "sekali", tanggal: "2026-12-19" },
      waktu: { jenis: "jam", jam: "08:00" },
      pemateri: [uah.id],
    });
    // Di luar pekan ini: tidak ikut.
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Tabligh Tahun Baru",
      pola: { jenis: "sekali", tanggal: "2026-12-31" },
      pemateri: [uah.id],
    });

    const profil = await t.anonim().pemateri.profil({ id: uah.id });

    expect(profil).toMatchObject({
      id: uah.id,
      nama: "Adi Hidayat",
      gelar: "Ustadz",
      gender: "pria",
      status: "terverifikasi",
      alias: ["UAH"],
      link: ["https://www.youtube.com/@AdiHidayatOfficial"],
      hariIni: "2026-12-15",
      pekan: expect.arrayContaining([{ tanggal: "2026-12-14", hari: "senin" }]),
    });
    expect(
      profil.kajian.map((k) => ({
        id: k.id,
        tempat: k.tempat.nama,
        sesi: k.sesi.map((s) => `${s.tanggal} ${s.jamMulai}`),
      })),
    ).toEqual([
      { id: tafsir.id, tempat: "Masjid Istiqlal", sesi: ["2026-12-17 19:30"] },
      { id: tabligh.id, tempat: "Masjid Al-Markaz Al-Islami", sesi: ["2026-12-19 08:00"] },
    ]);
    expect(profil.kajian[1]!.tempat).toEqual({
      id: makassar.id,
      nama: "Masjid Al-Markaz Al-Islami",
      jenis: "masjid",
      zonaWaktu: "WITA",
      lokasi: { lng: 119.4269, lat: -5.1347 },
    });
  });

  it("menerapkan Perubahan: libur, digantikan, dan menggantikan Pemateri lain", async () => {
    const tempat = await tanamTempat(t.db);
    const uah = await tanamPemateri(t.db, { nama: "Adi Hidayat" });
    const lain = await tanamPemateri(t.db, { nama: "Khalid Basalamah" });
    const rutin = await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Tafsir",
      pola: { jenis: "mingguan", hari: ["senin", "rabu", "jumat"] },
      pemateri: [uah.id],
    });
    // Kajian Pemateri lain yang Sabtu ini diisi UAH.
    const milikLain = await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Fiqih",
      pola: { jenis: "mingguan", hari: ["kamis", "sabtu"] },
      pemateri: [lain.id],
    });
    await tanamPerubahan(t.db, { kajianId: rutin.id, tanggal: "2026-12-16", jenis: "libur" });
    await tanamPerubahan(t.db, {
      kajianId: rutin.id,
      tanggal: "2026-12-18",
      jenis: "ganti_pemateri",
      pemateri: [lain.id],
    });
    await tanamPerubahan(t.db, {
      kajianId: milikLain.id,
      tanggal: "2026-12-19",
      jenis: "ganti_pemateri",
      pemateri: [uah.id],
      status: "terverifikasi",
    });
    // Perubahan Ditolak tidak berlaku.
    await tanamPerubahan(t.db, {
      kajianId: rutin.id,
      tanggal: "2026-12-14",
      jenis: "libur",
      status: "ditolak",
    });

    const profil = await t.anonim().pemateri.profil({ id: uah.id });

    expect(
      profil.kajian.flatMap((k) =>
        k.sesi.map((s) => ({
          judul: k.judul,
          tanggal: s.tanggal,
          libur: s.libur,
          pemateri: s.pemateri.map((p) => p.nama),
          semula: s.pemateriSemula?.map((p) => p.nama) ?? null,
        })),
      ),
    ).toEqual([
      {
        judul: "Tafsir",
        tanggal: "2026-12-14",
        libur: false,
        pemateri: ["Adi Hidayat"],
        semula: null,
      },
      {
        judul: "Tafsir",
        tanggal: "2026-12-16",
        libur: true,
        pemateri: ["Adi Hidayat"],
        semula: null,
      },
      {
        judul: "Tafsir",
        tanggal: "2026-12-18",
        libur: false,
        pemateri: ["Khalid Basalamah"],
        semula: ["Adi Hidayat"],
      },
      {
        judul: "Fiqih",
        tanggal: "2026-12-19",
        libur: false,
        pemateri: ["Adi Hidayat"],
        semula: ["Khalid Basalamah"],
      },
    ]);
  });
});

describe("pemateri.profil: data yang disembunyikan", () => {
  const t = useSeam1();

  async function akunDitahan() {
    const ditahan = fakePengguna({ ditahan: true });
    await createTestUser(t.db, ditahan);
    return ditahan.id;
  }

  it("NOT_FOUND untuk Pemateri yang tidak ada, digabung ke Pemateri Ditolak, atau Usulan akun Ditahan", async () => {
    const tujuan = await tanamPemateri(t.db, { nama: "Adi Hidayat", status: "ditolak" });
    const digabung = await tanamPemateri(t.db, { nama: "UAH", digabungKe: tujuan.id });
    const usulanDitahan = await tanamPemateri(t.db, {
      nama: "Nama Palsu",
      status: "usulan",
      pengusulId: await akunDitahan(),
    });

    for (const id of [crypto.randomUUID(), digabung.id, usulanDitahan.id]) {
      await expect(t.anonim().pemateri.profil({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });

  it("tidak menampilkan Kajian Ditolak, Berhenti, di Tempat Ditolak, atau Usulan akun Ditahan", async () => {
    const pengusulDitahan = await akunDitahan();
    const uah = await tanamPemateri(t.db, { nama: "Adi Hidayat" });
    const tempat = await tanamTempat(t.db);
    const tempatDitolak = await tanamTempat(t.db, { status: "ditolak" });
    const tempatDitahan = await tanamTempat(t.db, {
      status: "usulan",
      pengusulId: pengusulDitahan,
    });
    const tampil = await tanamKajian(t.db, { tempatId: tempat.id, pemateri: [uah.id] });
    await tanamKajian(t.db, { tempatId: tempat.id, status: "ditolak", pemateri: [uah.id] });
    await tanamKajian(t.db, { tempatId: tempat.id, status: "berhenti", pemateri: [uah.id] });
    await tanamKajian(t.db, { tempatId: tempatDitolak.id, pemateri: [uah.id] });
    await tanamKajian(t.db, { tempatId: tempatDitahan.id, pemateri: [uah.id] });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      status: "usulan",
      pengusulId: pengusulDitahan,
      pemateri: [uah.id],
    });
    // Info libur dari akun Ditahan tidak diterapkan.
    await tanamPerubahan(t.db, {
      kajianId: tampil.id,
      tanggal: "2026-12-15",
      jenis: "libur",
      pengusulId: pengusulDitahan,
    });

    const profil = await t.anonim().pemateri.profil({ id: uah.id });

    expect(profil.kajian.map((k) => k.id)).toEqual([tampil.id]);
    expect(profil.kajian[0]!.sesi).toEqual([
      expect.objectContaining({ tanggal: "2026-12-15", libur: false, perubahan: [] }),
    ]);
  });
});

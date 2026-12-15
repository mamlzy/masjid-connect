import type { Pola } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, jadi pekannya Senin 14 s.d. Ahad 20 Des.

describe("tempat.detail: Kajian dan Sesi sepekan", () => {
  const t = useSeam1();

  it("mengembalikan Kajian Rutin beserta Sesi-nya dalam pekan ini", async () => {
    const tempat = await tanamTempat(t.db);
    const fauzan = await tanamPemateri(t.db, { nama: "Ahmad Fauzan", gelar: "Ustadz" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Tafsir Juz 'Amma",
      tema: "Tafsir Ibnu Katsir",
      pola: { jenis: "mingguan", hari: ["selasa", "kamis"] },
      waktu: { jenis: "jam", jam: "19:30" },
      pemateri: [fauzan.id],
    });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });

    expect(detail.hariIni).toBe("2026-12-15");
    expect(detail.pekan.map((p) => p.tanggal)).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    const ustadzFauzan = {
      id: fauzan.id,
      nama: "Ahmad Fauzan",
      gelar: "Ustadz",
      gender: "pria",
      status: "usulan",
    };
    expect(detail.kajian).toEqual([
      {
        id: kajian.id,
        jenis: "rutin",
        judul: "Tafsir Juz 'Amma",
        tema: "Tafsir Ibnu Katsir",
        audiens: "umum",
        linkLive: null,
        catatan: null,
        status: "terverifikasi",
        pola: { jenis: "mingguan", hari: ["selasa", "kamis"] },
        waktu: { jenis: "jam", jam: "19:30" },
        pemateri: [ustadzFauzan],
        sesi: [
          {
            tanggal: "2026-12-15",
            hari: "selasa",
            jamMulai: "19:30",
            mulai: "2026-12-15T12:30:00.000Z",
            perkiraan: false,
            libur: false,
            berubah: false,
            pemateri: [ustadzFauzan],
            pemateriSemula: null,
            perubahan: [],
          },
          {
            tanggal: "2026-12-17",
            hari: "kamis",
            jamMulai: "19:30",
            mulai: "2026-12-17T12:30:00.000Z",
            perkiraan: false,
            libur: false,
            berubah: false,
            pemateri: [ustadzFauzan],
            pemateriSemula: null,
            perubahan: [],
          },
        ],
      },
    ]);
  });

  it("menerapkan Perubahan libur, ganti Pemateri, dan ganti jam pada Sesi-nya saja", async () => {
    const tempat = await tanamTempat(t.db);
    const fauzan = await tanamPemateri(t.db, { nama: "Ahmad Fauzan" });
    const dimas = await tanamPemateri(t.db, { nama: "Dimas Pratama", status: "terverifikasi" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      pola: { jenis: "mingguan", hari: ["senin", "selasa", "rabu", "kamis"] },
      waktu: { jenis: "jam", jam: "19:30" },
      pemateri: [fauzan.id],
    });
    const libur = await tanamPerubahan(t.db, {
      kajianId: kajian.id,
      tanggal: "2026-12-14",
      jenis: "libur",
      status: "terverifikasi",
    });
    const ganti = await tanamPerubahan(t.db, {
      kajianId: kajian.id,
      tanggal: "2026-12-15",
      jenis: "ganti_pemateri",
      pemateri: [dimas.id],
      status: "usulan",
    });
    const geser = await tanamPerubahan(t.db, {
      kajianId: kajian.id,
      tanggal: "2026-12-16",
      jenis: "ganti_jam",
      jam: "20:00",
      status: "usulan",
    });
    await tanamPerubahan(t.db, {
      kajianId: kajian.id,
      tanggal: "2026-12-17",
      jenis: "libur",
      status: "ditolak",
    });

    const {
      kajian: [hasil],
    } = await t.anonim().tempat.detail({ id: tempat.id });

    const [senin, selasa, rabu, kamis] = hasil!.sesi;
    expect(senin).toMatchObject({
      tanggal: "2026-12-14",
      libur: true,
      berubah: true,
      perubahan: [{ id: libur.id, jenis: "libur", status: "terverifikasi" }],
    });
    expect(selasa).toMatchObject({
      tanggal: "2026-12-15",
      libur: false,
      pemateri: [{ id: dimas.id, nama: "Dimas Pratama", status: "terverifikasi" }],
      pemateriSemula: [{ id: fauzan.id, nama: "Ahmad Fauzan" }],
      perubahan: [{ id: ganti.id, jenis: "ganti_pemateri", status: "usulan" }],
    });
    expect(rabu).toMatchObject({
      tanggal: "2026-12-16",
      jamMulai: "20:00",
      mulai: "2026-12-16T13:00:00.000Z",
      perubahan: [{ id: geser.id, jenis: "ganti_jam", status: "usulan" }],
    });
    expect(kamis).toMatchObject({
      tanggal: "2026-12-17",
      libur: false,
      berubah: false,
      jamMulai: "19:30",
      pemateri: [{ id: fauzan.id }],
      pemateriSemula: null,
      perubahan: [],
    });
  });

  it("menampilkan Kajian Usulan dengan statusnya, menyembunyikan yang Ditolak dan Berhenti", async () => {
    const tempat = await tanamTempat(t.db);
    const lain = await tanamTempat(t.db, { nama: "Masjid Lain" });
    const pola: Pola = { jenis: "mingguan", hari: ["rabu"] };
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Usulan Isya",
      status: "usulan",
      pola,
      waktu: { jenis: "jam", jam: "19:45" },
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Subuh",
      status: "terverifikasi",
      pola,
      waktu: { jenis: "jam", jam: "05:00" },
    });
    await tanamKajian(t.db, { tempatId: tempat.id, judul: "Palsu", status: "ditolak", pola });
    await tanamKajian(t.db, { tempatId: tempat.id, judul: "Bubar", status: "berhenti", pola });
    await tanamKajian(t.db, { tempatId: lain.id, judul: "Di Tempat lain", pola });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });

    expect(detail.kajian.map((k) => [k.judul, k.status])).toEqual([
      ["Subuh", "terverifikasi"],
      ["Usulan Isya", "usulan"],
    ]);
  });

  it("menghitung pekan lain bila diberi tanggal, termasuk pola bulanan dan Kajian Sekali", async () => {
    const tempat = await tanamTempat(t.db);
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Kitab bulanan",
      pola: { jenis: "bulanan", hari: "sabtu", pekanKe: [1, 3] },
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Tabligh Akbar",
      jenis: "sekali",
      pola: { jenis: "sekali", tanggal: "2027-01-03" },
    });

    const pekanIni = await t.anonim().tempat.detail({ id: tempat.id });
    // Sabtu 19 Des adalah Sabtu ke-3 di bulan Desember.
    expect(pekanIni.kajian.map((k) => [k.judul, k.sesi.map((s) => s.tanggal)])).toEqual([
      ["Kitab bulanan", ["2026-12-19"]],
    ]);

    const pekanDepan = await t.anonim().tempat.detail({ id: tempat.id, tanggal: "2027-01-01" });
    expect(pekanDepan.pekan[0]).toEqual({ tanggal: "2026-12-28", hari: "senin" });
    expect(pekanDepan.hariIni).toBe("2026-12-15");
    expect(pekanDepan.kajian.map((k) => [k.judul, k.jenis, k.sesi.map((s) => s.tanggal)])).toEqual([
      ["Kitab bulanan", "rutin", ["2027-01-02"]],
      ["Tabligh Akbar", "sekali", ["2027-01-03"]],
    ]);
  });

  it("menentukan hari ini dan pekan menurut zona waktu Tempat", async () => {
    // Ahad 20 Des 23:30 WIB sudah Senin 21 Des 00:30 di Makassar (WITA).
    t.clock.set("2026-12-20T23:30:00+07:00");
    const makassar = await tanamTempat(t.db, {
      nama: "Masjid Raya Makassar",
      lokasi: { x: 119.4327, y: -5.1477 },
      zonaWaktu: "WITA",
    });
    await tanamKajian(t.db, {
      tempatId: makassar.id,
      pola: { jenis: "mingguan", hari: ["senin"] },
      waktu: { jenis: "bada", sholat: "maghrib" },
    });

    const detail = await t.anonim().tempat.detail({ id: makassar.id });

    expect(detail.hariIni).toBe("2026-12-21");
    expect(detail.pekan[0]!.tanggal).toBe("2026-12-21");
    const [sesi] = detail.kajian[0]!.sesi;
    expect(sesi).toMatchObject({ tanggal: "2026-12-21", perkiraan: true });
    expect(sesi!.jamMulai).toMatch(/^18:/);
  });

  it("mendaftar Pemateri yang mengisi Kajian tampil di Tempat itu, tanpa dobel", async () => {
    const tempat = await tanamTempat(t.db);
    const fauzan = await tanamPemateri(t.db, { nama: "Ahmad Fauzan", gelar: "Ustadz" });
    const nurul = await tanamPemateri(t.db, {
      nama: "Nurul Aini",
      gelar: "Ustadzah",
      gender: "wanita",
    });
    const dibuang = await tanamPemateri(t.db, { nama: "Pemateri Kajian Ditolak" });
    // Kajian bulanan tanpa Sesi pekan ini tetap menyumbang Pemateri-nya.
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      pola: { jenis: "bulanan", hari: "sabtu", pekanKe: [1] },
      pemateri: [nurul.id, fauzan.id],
    });
    await tanamKajian(t.db, { tempatId: tempat.id, pemateri: [fauzan.id] });
    await tanamKajian(t.db, { tempatId: tempat.id, status: "ditolak", pemateri: [dibuang.id] });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });

    expect(detail.pemateri).toEqual([
      { id: fauzan.id, nama: "Ahmad Fauzan", gelar: "Ustadz", gender: "pria", status: "usulan" },
      { id: nurul.id, nama: "Nurul Aini", gelar: "Ustadzah", gender: "wanita", status: "usulan" },
    ]);
  });

  it("menyembunyikan Tempat yang Ditolak dengan NOT_FOUND", async () => {
    const ditolak = await tanamTempat(t.db, { status: "ditolak" });

    await expect(t.anonim().tempat.detail({ id: ditolak.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("menyertakan fasilitas Tempat bila sudah diisi", async () => {
    const lengkap = await tanamTempat(t.db, { fasilitas: ["parkir_motor", "area_akhwat"] });
    const kosong = await tanamTempat(t.db);

    expect((await t.anonim().tempat.detail({ id: lengkap.id })).fasilitas).toEqual([
      "parkir_motor",
      "area_akhwat",
    ]);
    expect((await t.anonim().tempat.detail({ id: kosong.id })).fasilitas).toEqual([]);
  });
});

describe("tempat.detail: jadwal sholat hari ini", () => {
  const t = useSeam1();

  it("memberi jadwal sholat hari ini di Tempat dan menyorot sholat berikutnya", async () => {
    const tempat = await tanamTempat(t.db);

    const { sholat } = await t.anonim().tempat.detail({ id: tempat.id });

    // Acuan Kemenag Jakarta 15 Des 2026: Isya 19:21; jam test 19:00 WIB.
    expect(sholat.hariIni.map((s) => s.sholat)).toEqual([
      "subuh",
      "dzuhur",
      "ashar",
      "maghrib",
      "isya",
    ]);
    expect(sholat.berikutnya).toMatchObject({ sholat: "isya", tanggal: "2026-12-15" });
    expect(sholat.hariIni[4]!.jam).toBe(sholat.berikutnya.jam);
  });

  it("selepas Isya, sholat berikutnya adalah Subuh esok hari", async () => {
    t.clock.set("2026-12-15T21:00:00+07:00");
    const tempat = await tanamTempat(t.db);

    const { sholat } = await t.anonim().tempat.detail({ id: tempat.id });

    expect(sholat.berikutnya).toMatchObject({ sholat: "subuh", tanggal: "2026-12-16" });
  });
});

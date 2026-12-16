import type { Pola } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, jadi pekannya Senin 14 s.d. Ahad 20 Des.

describe("tempat.detail: Kajian dan Sesi sepekan", () => {
  const t = useSeam1();

  it("mengembalikan Kajian Rutin beserta Sesi-nya dalam pekan ini", async () => {
    const tempat = await tanamTempat(t.db);
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tafsir Juz 'Amma",
      topic: "Tafsir Ibnu Katsir",
      pattern: { kind: "weekly", days: ["tuesday", "thursday"] },
      timing: { kind: "fixed", time: "19:30" },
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
      gender: "male",
      status: "proposed",
    };
    expect(detail.kajian).toEqual([
      {
        id: kajian.id,
        jenis: "recurring",
        judul: "Tafsir Juz 'Amma",
        tema: "Tafsir Ibnu Katsir",
        audiens: "general",
        linkLive: null,
        catatan: null,
        status: "verified",
        pola: { kind: "weekly", days: ["tuesday", "thursday"] },
        waktu: { kind: "fixed", time: "19:30" },
        pemateri: [ustadzFauzan],
        sesi: [
          {
            tanggal: "2026-12-15",
            hari: "tuesday",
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
            hari: "thursday",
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
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan" });
    const dimas = await tanamPemateri(t.db, { name: "Dimas Pratama", status: "verified" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      pattern: { kind: "weekly", days: ["monday", "tuesday", "wednesday", "thursday"] },
      timing: { kind: "fixed", time: "19:30" },
      pemateri: [fauzan.id],
    });
    const libur = await tanamPerubahan(t.db, {
      lectureId: kajian.id,
      occurrenceDate: "2026-12-14",
      kind: "cancelled",
      status: "verified",
    });
    const ganti = await tanamPerubahan(t.db, {
      lectureId: kajian.id,
      occurrenceDate: "2026-12-15",
      kind: "speaker_changed",
      speakerIds: [dimas.id],
      status: "proposed",
    });
    const geser = await tanamPerubahan(t.db, {
      lectureId: kajian.id,
      occurrenceDate: "2026-12-16",
      kind: "time_changed",
      time: "20:00",
      status: "proposed",
    });
    await tanamPerubahan(t.db, {
      lectureId: kajian.id,
      occurrenceDate: "2026-12-17",
      kind: "cancelled",
      status: "rejected",
    });

    const {
      kajian: [hasil],
    } = await t.anonim().tempat.detail({ id: tempat.id });

    const [senin, selasa, rabu, kamis] = hasil!.sesi;
    expect(senin).toMatchObject({
      tanggal: "2026-12-14",
      libur: true,
      berubah: true,
      perubahan: [{ id: libur.id, jenis: "cancelled", status: "verified" }],
    });
    expect(selasa).toMatchObject({
      tanggal: "2026-12-15",
      libur: false,
      pemateri: [{ id: dimas.id, nama: "Dimas Pratama", status: "verified" }],
      pemateriSemula: [{ id: fauzan.id, nama: "Ahmad Fauzan" }],
      perubahan: [{ id: ganti.id, jenis: "speaker_changed", status: "proposed" }],
    });
    expect(rabu).toMatchObject({
      tanggal: "2026-12-16",
      jamMulai: "20:00",
      mulai: "2026-12-16T13:00:00.000Z",
      perubahan: [{ id: geser.id, jenis: "time_changed", status: "proposed" }],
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
    const lain = await tanamTempat(t.db, { name: "Masjid Lain" });
    const pola: Pola = { kind: "weekly", days: ["wednesday"] };
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Usulan Isya",
      status: "proposed",
      pattern: pola,
      timing: { kind: "fixed", time: "19:45" },
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Subuh",
      status: "verified",
      pattern: pola,
      timing: { kind: "fixed", time: "05:00" },
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Palsu",
      status: "rejected",
      pattern: pola,
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Bubar",
      status: "discontinued",
      pattern: pola,
    });
    await tanamKajian(t.db, { tempatId: lain.id, title: "Di Tempat lain", pattern: pola });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });

    expect(detail.kajian.map((k) => [k.judul, k.status])).toEqual([
      ["Subuh", "verified"],
      ["Usulan Isya", "proposed"],
    ]);
  });

  it("menghitung pekan lain bila diberi tanggal, termasuk pola bulanan dan Kajian Sekali", async () => {
    const tempat = await tanamTempat(t.db);
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Kitab bulanan",
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1, 3] },
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tabligh Akbar",
      kind: "one_off",
      pattern: { kind: "one_off", date: "2027-01-03" },
    });

    const pekanIni = await t.anonim().tempat.detail({ id: tempat.id });
    // Sabtu 19 Des adalah Sabtu ke-3 di bulan Desember.
    expect(pekanIni.kajian.map((k) => [k.judul, k.sesi.map((s) => s.tanggal)])).toEqual([
      ["Kitab bulanan", ["2026-12-19"]],
    ]);

    const pekanDepan = await t.anonim().tempat.detail({ id: tempat.id, tanggal: "2027-01-01" });
    expect(pekanDepan.pekan[0]).toEqual({ tanggal: "2026-12-28", hari: "monday" });
    expect(pekanDepan.hariIni).toBe("2026-12-15");
    expect(pekanDepan.kajian.map((k) => [k.judul, k.jenis, k.sesi.map((s) => s.tanggal)])).toEqual([
      ["Kitab bulanan", "recurring", ["2027-01-02"]],
      ["Tabligh Akbar", "one_off", ["2027-01-03"]],
    ]);
  });

  it("menentukan hari ini dan pekan menurut zona waktu Tempat", async () => {
    // Ahad 20 Des 23:30 WIB sudah Senin 21 Des 00:30 di Makassar (WITA).
    t.clock.set("2026-12-20T23:30:00+07:00");
    const makassar = await tanamTempat(t.db, {
      name: "Masjid Raya Makassar",
      location: { x: 119.4327, y: -5.1477 },
      timeZone: "WITA",
    });
    await tanamKajian(t.db, {
      tempatId: makassar.id,
      pattern: { kind: "weekly", days: ["monday"] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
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
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const nurul = await tanamPemateri(t.db, {
      name: "Nurul Aini",
      honorific: "Ustadzah",
      gender: "female",
    });
    const dibuang = await tanamPemateri(t.db, { name: "Pemateri Kajian Ditolak" });
    // Kajian bulanan tanpa Sesi pekan ini tetap menyumbang Pemateri-nya.
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1] },
      pemateri: [nurul.id, fauzan.id],
    });
    await tanamKajian(t.db, { tempatId: tempat.id, pemateri: [fauzan.id] });
    await tanamKajian(t.db, { tempatId: tempat.id, status: "rejected", pemateri: [dibuang.id] });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });

    expect(detail.pemateri).toEqual([
      { id: fauzan.id, nama: "Ahmad Fauzan", gelar: "Ustadz", gender: "male", status: "proposed" },
      { id: nurul.id, nama: "Nurul Aini", gelar: "Ustadzah", gender: "female", status: "proposed" },
    ]);
  });

  it("menyembunyikan Tempat yang Ditolak dengan NOT_FOUND", async () => {
    const ditolak = await tanamTempat(t.db, { status: "rejected" });

    await expect(t.anonim().tempat.detail({ id: ditolak.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("menyertakan fasilitas Tempat bila sudah diisi", async () => {
    const lengkap = await tanamTempat(t.db, { facilities: ["motorcycle_parking", "womens_area"] });
    const kosong = await tanamTempat(t.db);

    expect((await t.anonim().tempat.detail({ id: lengkap.id })).fasilitas).toEqual([
      "motorcycle_parking",
      "womens_area",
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
      "fajr",
      "dhuhr",
      "asr",
      "maghrib",
      "isha",
    ]);
    expect(sholat.berikutnya).toMatchObject({ sholat: "isha", tanggal: "2026-12-15" });
    expect(sholat.hariIni[4]!.jam).toBe(sholat.berikutnya.jam);
  });

  it("selepas Isya, sholat berikutnya adalah Subuh esok hari", async () => {
    t.clock.set("2026-12-15T21:00:00+07:00");
    const tempat = await tanamTempat(t.db);

    const { sholat } = await t.anonim().tempat.detail({ id: tempat.id });

    expect(sholat.berikutnya).toMatchObject({ sholat: "fajr", tanggal: "2026-12-16" });
  });
});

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
});

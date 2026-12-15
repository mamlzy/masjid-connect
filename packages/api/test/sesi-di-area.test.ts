import type { Pola } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.
// Area yang terlihat: sekitar Jakarta Pusat.
const JAKARTA_PUSAT = { barat: 106.8, selatan: -6.2, timur: 106.85, utara: -6.15 };
const DI_AREA = { x: 106.8313, y: -6.1702 };
const DI_LUAR = { x: 106.7972, y: -6.5944 }; // Bogor
const selasa: Pola = { jenis: "mingguan", hari: ["selasa"] };
const rabu: Pola = { jenis: "mingguan", hari: ["rabu"] };
const judulSesi = (h: { sesi: { kajian: { judul: string } }[] }) =>
  h.sesi.map((s) => s.kajian.judul);

describe("sesi.diArea: bottom sheet Peta", () => {
  const t = useSeam1();

  it("menghitung dan mendaftar Sesi hari ini di area yang terlihat, urut jam", async () => {
    const istiqlal = await tanamTempat(t.db, { nama: "Masjid Istiqlal", lokasi: DI_AREA });
    const bogor = await tanamTempat(t.db, { nama: "Masjid Raya Bogor", lokasi: DI_LUAR });
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Fiqih",
      pola: selasa,
      waktu: { jenis: "jam", jam: "20:00" },
    });
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Tafsir",
      pola: selasa,
      waktu: { jenis: "jam", jam: "19:30" },
    });
    await tanamKajian(t.db, { tempatId: istiqlal.id, judul: "Hari lain", pola: rabu });
    await tanamKajian(t.db, { tempatId: bogor.id, judul: "Di luar area", pola: selasa });

    const hasil = await t.anonim().sesi.diArea({ batas: JAKARTA_PUSAT });

    expect(hasil.dari).toBe("2026-12-15");
    expect(hasil.sampai).toBe("2026-12-15");
    expect(hasil.jumlah).toBe(2);
    expect(judulSesi(hasil)).toEqual(["Tafsir", "Fiqih"]);
    expect(hasil.sesi[0]).toMatchObject({
      sesi: { tanggal: "2026-12-15", jamMulai: "19:30" },
      tempat: { id: istiqlal.id, nama: "Masjid Istiqlal", status: "terverifikasi" },
    });
  });

  it("memakai filter chip: khusus muslimah, malam, live, hanya terverifikasi", async () => {
    const tempat = await tanamTempat(t.db, { lokasi: DI_AREA });
    const kajian = (judul: string, data: Partial<Parameters<typeof tanamKajian>[1]>) =>
      tanamKajian(t.db, { tempatId: tempat.id, judul, pola: selasa, ...data });
    await kajian("Umum pagi", { waktu: { jenis: "jam", jam: "08:00" } });
    await kajian("Muslimah malam", { audiens: "muslimah", waktu: { jenis: "jam", jam: "19:30" } });
    await kajian("Live malam", {
      linkLive: "https://youtu.be/x",
      waktu: { jenis: "jam", jam: "20:00" },
    });
    await kajian("Usulan malam", { status: "usulan", waktu: { jenis: "jam", jam: "20:30" } });

    const cari = (filter: object) =>
      t.anonim().sesi.diArea({ batas: JAKARTA_PUSAT, filter }).then(judulSesi);

    expect(await cari({ khususMuslimah: true })).toEqual(["Muslimah malam"]);
    expect(await cari({ waktu: ["malam"] })).toEqual([
      "Muslimah malam",
      "Live malam",
      "Usulan malam",
    ]);
    expect(await cari({ adaLive: true })).toEqual(["Live malam"]);
    expect(await cari({ hanyaTerverifikasi: true, waktu: ["malam"] })).toEqual([
      "Muslimah malam",
      "Live malam",
    ]);
  });

  it("tanpa chip Hari ini: Sesi tujuh hari ke depan", async () => {
    const tempat = await tanamTempat(t.db, { lokasi: DI_AREA });
    await tanamKajian(t.db, { tempatId: tempat.id, judul: "Rabu", pola: rabu });
    await tanamKajian(t.db, { tempatId: tempat.id, judul: "Selasa", pola: selasa });

    const hasil = await t.anonim().sesi.diArea({ batas: JAKARTA_PUSAT, hariIni: false });

    expect(hasil.dari).toBe("2026-12-15");
    expect(hasil.sampai).toBe("2026-12-21");
    expect(hasil.sesi.map((s) => [s.sesi.tanggal, s.kajian.judul])).toEqual([
      ["2026-12-15", "Selasa"],
      ["2026-12-16", "Rabu"],
    ]);
  });
});

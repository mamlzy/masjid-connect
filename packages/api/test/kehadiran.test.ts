import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

async function kajianSelasaKamis(t: ReturnType<typeof useSeam1>) {
  const tempat = await tanamTempat(t.db, { name: "Istiqlal" });
  return tanamKajian(t.db, {
    tempatId: tempat.id,
    title: "Tafsir Juz 'Amma",
    pattern: { kind: "weekly", days: ["monday", "tuesday", "thursday"] },
    timing: { kind: "fixed", time: "19:30" },
  });
}

describe("kehadiran: catat dan batal", () => {
  const t = useSeam1();

  it("ditolak untuk Sesi yang belum dimulai, bisa setelah Sesi dimulai", async () => {
    const kajian = await kajianSelasaKamis(t);
    const aisyah = t.pengguna();

    // Kamis depan, dan Selasa 19:30 saat jam baru 19:00.
    await expect(
      aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-17" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-15" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await aisyah.kehadiran.riwayat()).toEqual([]);

    t.clock.set("2026-12-15T19:45:00+07:00"); // Sesi sedang berlangsung
    await aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-15" });
    expect((await aisyah.kehadiran.riwayat()).map((k) => k.tanggal)).toEqual(["2026-12-15"]);
  });

  it("bisa dicatat untuk Sesi yang sudah lewat, tampil di Kajianku, lalu dibatalkan", async () => {
    const kajian = await kajianSelasaKamis(t);
    const aisyah = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "tempat", id: kajian.placeId });

    await aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-14" });
    await aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-14" }); // dua kali: tetap satu

    expect(await aisyah.kehadiran.riwayat()).toEqual([
      {
        tanggal: "2026-12-14",
        kajian: { id: kajian.id, judul: "Tafsir Juz 'Amma" },
        tempat: { id: kajian.placeId, nama: "Istiqlal" },
        dicatatPada: "2026-12-15T12:00:00.000Z",
      },
    ]);
    const hadirDiKajianku = async () =>
      (await aisyah.kajianku.pekan({})).hari
        .flatMap((h) => h.kelompok.flatMap((k) => k.sesi))
        .filter((s) => s.hadir)
        .map((s) => s.sesi.tanggal);
    expect(await hadirDiKajianku()).toEqual(["2026-12-14"]);

    await aisyah.kehadiran.batal({ kajianId: kajian.id, tanggal: "2026-12-14" });
    expect(await aisyah.kehadiran.riwayat()).toEqual([]);
    expect(await hadirDiKajianku()).toEqual([]);
  });

  it("riwayat urut dari Sesi terbaru", async () => {
    const kajian = await kajianSelasaKamis(t);
    const aisyah = t.pengguna();

    await aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-08" });
    await aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-14" });
    await aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-10" });

    expect((await aisyah.kehadiran.riwayat()).map((k) => k.tanggal)).toEqual([
      "2026-12-14",
      "2026-12-10",
      "2026-12-08",
    ]);
  });

  it("ditolak untuk tanggal tanpa Sesi atau Sesi yang libur", async () => {
    const kajian = await kajianSelasaKamis(t);
    await tanamPerubahan(t.db, {
      lectureId: kajian.id,
      occurrenceDate: "2026-12-14",
      kind: "cancelled",
    });
    const aisyah = t.pengguna();

    await expect(
      aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-13" }), // Ahad
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-14" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("Kajian yang tidak ada ditolak", async () => {
    await expect(
      t.pengguna().kehadiran.catat({
        kajianId: "00000000-0000-4000-8000-000000000000",
        tanggal: "2026-12-14",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("kehadiran: riwayat hanya untuk pemiliknya", () => {
  const t = useSeam1();

  it("Pengguna lain dan pengunjung anonim tidak melihat Kehadiran orang lain", async () => {
    const kajian = await kajianSelasaKamis(t);
    const aisyah = t.pengguna();
    await aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-14" });

    expect(await t.pengguna().kehadiran.riwayat()).toEqual([]);
    await expect(t.anonim().kehadiran.riwayat()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      t.anonim().kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-14" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await aisyah.kehadiran.riwayat()).toHaveLength(1);
  });

  it("membatalkan hanya menghapus Kehadiran milik sendiri", async () => {
    const kajian = await kajianSelasaKamis(t);
    const aisyah = t.pengguna();
    await aisyah.kehadiran.catat({ kajianId: kajian.id, tanggal: "2026-12-14" });

    await t.pengguna().kehadiran.batal({ kajianId: kajian.id, tanggal: "2026-12-14" });

    expect(await aisyah.kehadiran.riwayat()).toHaveLength(1);
  });
});

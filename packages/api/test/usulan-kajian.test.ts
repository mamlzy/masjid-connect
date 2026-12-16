import type { WaktuKajian } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, jadi pekannya Senin 14 s.d. Ahad 20 Des.

const dasar: { judul: string; waktu: WaktuKajian; pemateri: [] } = {
  judul: "Tafsir Juz 'Amma",
  waktu: { kind: "fixed", time: "19:30" },
  pemateri: [],
};

describe("kajian.usulkan", () => {
  const t = useSeam1();

  it("Kajian Rutin mingguan langsung tampil sebagai Usulan di detail Tempat", async () => {
    const tempat = await tanamTempat(t.db);

    const hasil = await t.pengguna().kajian.usulkan({
      ...dasar,
      tempatId: tempat.id,
      pola: { kind: "weekly", days: ["wednesday", "friday"] },
      tema: "Tafsir Ibnu Katsir",
      audiens: "women",
      linkLive: "https://youtube.com/@masjidcontoh",
      catatan: "Bawa mushaf",
    });

    expect(hasil.hasil).toBe("dibuat");
    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.kajian).toHaveLength(1);
    expect(detail.kajian[0]).toMatchObject({
      id: hasil.hasil === "dibuat" ? hasil.kajian.id : "",
      jenis: "recurring",
      judul: "Tafsir Juz 'Amma",
      tema: "Tafsir Ibnu Katsir",
      audiens: "women",
      linkLive: "https://youtube.com/@masjidcontoh",
      catatan: "Bawa mushaf",
      status: "proposed",
      pola: { kind: "weekly", days: ["wednesday", "friday"] },
      waktu: { kind: "fixed", time: "19:30" },
      pemateri: [],
    });
    expect(detail.kajian[0]!.sesi.map((s) => s.tanggal)).toEqual(["2026-12-16", "2026-12-18"]);
  });

  it("Kajian Rutin bulanan pekan ke-N tampil di pekan yang memuat Sesi-nya", async () => {
    const tempat = await tanamTempat(t.db);

    await t.pengguna().kajian.usulkan({
      ...dasar,
      tempatId: tempat.id,
      judul: "Kajian Kitab Riyadhus Shalihin",
      pola: { kind: "monthly", day: "saturday", weeksOfMonth: [1, 3] },
      waktu: { kind: "after_prayer", prayer: "maghrib" },
    });

    // Sabtu 19 Des 2026 adalah Sabtu ke-3; Sabtu 2 Jan 2027 adalah Sabtu ke-1.
    const pekanIni = await t.anonim().tempat.detail({ id: tempat.id });
    expect(pekanIni.kajian.map((k) => [k.status, k.sesi.map((s) => s.tanggal)])).toEqual([
      ["proposed", ["2026-12-19"]],
    ]);
    const pekanDepan = await t.anonim().tempat.detail({ id: tempat.id, tanggal: "2026-12-22" });
    expect(pekanDepan.kajian).toEqual([]);
    const awalJanuari = await t.anonim().tempat.detail({ id: tempat.id, tanggal: "2027-01-02" });
    expect(awalJanuari.kajian[0]!.sesi.map((s) => s.tanggal)).toEqual(["2027-01-02"]);
    expect(awalJanuari.kajian[0]!.sesi[0]!.perkiraan).toBe(true);
  });

  it("Kajian Sekali tampil di tanggalnya", async () => {
    const tempat = await tanamTempat(t.db);

    await t.pengguna().kajian.usulkan({
      ...dasar,
      tempatId: tempat.id,
      judul: "Tabligh Akbar",
      pola: { kind: "one_off", date: "2026-12-27" },
      waktu: { kind: "fixed", time: "08:00" },
    });

    const detail = await t.anonim().tempat.detail({ id: tempat.id, tanggal: "2026-12-27" });
    expect(detail.kajian.map((k) => [k.jenis, k.status, k.sesi.map((s) => s.tanggal)])).toEqual([
      ["one_off", "proposed", ["2026-12-27"]],
    ]);
  });

  it("pengunjung yang belum login tidak bisa mengusulkan", async () => {
    const tempat = await tanamTempat(t.db);
    await expect(
      t.anonim().kajian.usulkan({
        ...dasar,
        tempatId: tempat.id,
        pola: { kind: "weekly", days: ["wednesday"] },
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("kajian.usulkan: validasi", () => {
  const t = useSeam1();

  it.each([
    ["judul kosong", { judul: "  " }, "Judul wajib diisi"],
    ["tanpa hari", { pola: { kind: "weekly", days: [] } }, "Pilih minimal satu hari"],
    [
      "tanpa pekan",
      { pola: { kind: "monthly", day: "saturday", weeksOfMonth: [] } },
      "Pilih minimal satu pekan",
    ],
    [
      "pekan ke-6",
      { pola: { kind: "monthly", day: "saturday", weeksOfMonth: [6] } },
      "Pekan ke-N hanya 1 sampai 5",
    ],
    ["jam tidak valid", { waktu: { kind: "fixed", time: "25:00" } }, "Jam tidak valid"],
    ["link live bukan URL", { linkLive: "youtube" }, "Link live harus berupa URL"],
    [
      "nama Pemateri baru kosong",
      { pemateri: [{ baru: { nama: " ", gelar: "Ustadz" } }] },
      "Nama Pemateri wajib diisi",
    ],
  ])("%s", async (_, ubah, pesan) => {
    const tempat = await tanamTempat(t.db);
    await expect(
      t.pengguna().kajian.usulkan({
        ...dasar,
        tempatId: tempat.id,
        pola: { kind: "weekly", days: ["wednesday"] },
        ...(ubah as object),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: pesan });
  });

  it("Kajian Sekali tidak boleh bertanggal lampau (menurut tanggal di Tempat)", async () => {
    const tempat = await tanamTempat(t.db);
    const pengguna = t.pengguna();
    const sekali = (tanggal: string) => ({
      ...dasar,
      tempatId: tempat.id,
      pola: { kind: "one_off" as const, date: tanggal },
    });

    await expect(pengguna.kajian.usulkan(sekali("2026-12-14"))).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Tanggal sudah lewat",
    });
    expect((await pengguna.kajian.usulkan(sekali("2026-12-15"))).hasil).toBe("dibuat");
  });

  it("Tempat yang tidak ada ditolak", async () => {
    await expect(
      t.pengguna().kajian.usulkan({
        ...dasar,
        tempatId: "00000000-0000-4000-8000-000000000000",
        pola: { kind: "weekly", days: ["wednesday"] },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Tempat tidak ditemukan" });
  });
});

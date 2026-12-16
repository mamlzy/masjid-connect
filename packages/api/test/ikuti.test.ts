import { speakerFollows } from "@workspace/db";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamPemateri, tanamTempat } from "./support/tanam.ts";

describe("ikuti: Ikuti dan berhenti Ikuti Tempat", () => {
  const t = useSeam1();

  it("jumlah pengikut Tempat tampil di detail Tempat dan turun saat berhenti Ikuti", async () => {
    const tempat = await tanamTempat(t.db, { name: "Masjid Nurul Iman" });
    const aisyah = t.pengguna();
    const budi = t.pengguna();

    expect((await t.anonim().tempat.detail({ id: tempat.id })).jumlahPengikut).toBe(0);

    await aisyah.ikuti.tambah({ jenis: "tempat", id: tempat.id });
    await budi.ikuti.tambah({ jenis: "tempat", id: tempat.id });
    expect((await t.anonim().tempat.detail({ id: tempat.id })).jumlahPengikut).toBe(2);

    await budi.ikuti.hapus({ jenis: "tempat", id: tempat.id });
    expect((await t.anonim().tempat.detail({ id: tempat.id })).jumlahPengikut).toBe(1);
  });

  it("Ikuti dua kali tetap dihitung satu", async () => {
    const tempat = await tanamTempat(t.db);
    const aisyah = t.pengguna();

    await aisyah.ikuti.tambah({ jenis: "tempat", id: tempat.id });
    const hasil = await aisyah.ikuti.tambah({ jenis: "tempat", id: tempat.id });

    expect(hasil).toEqual({ diikuti: true, jumlahPengikut: 1 });
  });

  it("daftar Ikuti berisi Tempat dan Pemateri yang diikuti Pengguna itu saja", async () => {
    const istiqlal = await tanamTempat(t.db, { name: "Masjid Istiqlal" });
    const cutMeutia = await tanamTempat(t.db, { name: "Masjid Cut Meutia" });
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const aisyah = t.pengguna();
    const budi = t.pengguna();

    await aisyah.ikuti.tambah({ jenis: "tempat", id: istiqlal.id });
    await aisyah.ikuti.tambah({ jenis: "pemateri", id: fauzan.id });
    await budi.ikuti.tambah({ jenis: "tempat", id: cutMeutia.id });

    const daftar = await aisyah.ikuti.daftar();
    expect(daftar.tempat.map((x) => x.nama)).toEqual(["Masjid Istiqlal"]);
    expect(daftar.pemateri).toEqual([
      { id: fauzan.id, nama: "Ahmad Fauzan", gelar: "Ustadz", gender: "male", status: "proposed" },
    ]);

    await aisyah.ikuti.hapus({ jenis: "pemateri", id: fauzan.id });
    expect((await aisyah.ikuti.daftar()).pemateri).toEqual([]);
  });

  it("butuh login", async () => {
    const tempat = await tanamTempat(t.db);
    await expect(t.anonim().ikuti.tambah({ jenis: "tempat", id: tempat.id })).rejects.toMatchObject(
      { code: "UNAUTHORIZED" },
    );
    await expect(t.anonim().ikuti.daftar()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("Tempat atau Pemateri yang tidak ada (atau Tempat Ditolak) tidak bisa diikuti", async () => {
    const ditolak = await tanamTempat(t.db, { status: "rejected" });
    const aisyah = t.pengguna();

    await expect(aisyah.ikuti.tambah({ jenis: "tempat", id: ditolak.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      aisyah.ikuti.tambah({ jenis: "pemateri", id: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("ikuti: Pemateri yang sudah digabung", () => {
  const t = useSeam1();

  it("tidak muncul di daftar Ikuti, meski baris Ikuti-nya tertinggal", async () => {
    const tujuan = await tanamPemateri(t.db, { name: "Adi Hidayat" });
    const sumber = await tanamPemateri(t.db, { name: "UAH", mergedIntoId: tujuan.id });
    const aisyah = t.pengguna({ id: "aisyah" });
    await aisyah.ikuti.daftar(); // membuat baris Pengguna
    await t.db
      .insert(speakerFollows)
      .values({ userId: "aisyah", speakerId: sumber.id, createdAt: t.clock.now() });

    expect((await aisyah.ikuti.daftar()).pemateri).toEqual([]);
  });
});

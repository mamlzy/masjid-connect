import { lectures as tabelKajian, places as tabelTempat } from "@workspace/db";
import type { Pola, WaktuKajian } from "@workspace/jadwal";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { fakePengguna } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";
import { createTestUser } from "./support/test-user.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

describe("bagikan.kajian", () => {
  const t = useSeam1();

  it("mengembalikan Kajian, Tempat, Sesi mendatang, dan isi kartu preview", async () => {
    const tempat = await tanamTempat(t.db, {
      name: "Masjid Raya Makassar",
      address: "Jl. Masjid Raya, Makassar",
      location: { x: 119.4221, y: -5.1365 },
      timeZone: "WITA",
    });
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const hasan = await tanamPemateri(t.db, { name: "Hasan Basri", honorific: null });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["thursday", "monday"] },
      timing: { kind: "fixed", time: "19:30" },
      pemateri: [fauzan.id, hasan.id],
    });

    const hasil = await t.anonim().bagikan.kajian({ id: kajian.id });

    expect(hasil.kajian.id).toBe(kajian.id);
    expect(hasil.kajian.judul).toBe("Tafsir Juz 'Amma");
    expect(hasil.tempat).toMatchObject({
      id: tempat.id,
      nama: "Masjid Raya Makassar",
      alamat: "Jl. Masjid Raya, Makassar",
      zonaWaktu: "WITA",
    });
    expect(hasil.hariIni).toBe("2026-12-15");
    // Empat pekan ke depan dari hari ini (Tempat WITA): Kamis 17 s.d. Senin 11 Jan.
    expect(hasil.kajian.sesi.map((s) => s.tanggal)).toEqual([
      "2026-12-17",
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
      "2026-12-31",
      "2027-01-04",
      "2027-01-07",
      "2027-01-11",
    ]);
    expect(hasil.og.kartu).toEqual({
      label: "Kajian Rutin",
      judul: "Tafsir Juz 'Amma",
      subjudul: "Ust. Ahmad Fauzan, Hasan Basri",
      baris: ["Setiap Senin & Kamis · 19:30 WITA"],
      tempat: "Masjid Raya Makassar",
      alamat: "Jl. Masjid Raya, Makassar",
      terverifikasi: true,
    });
    expect(hasil.og.judul).toBe("Tafsir Juz 'Amma · Ust. Ahmad Fauzan, Hasan Basri");
    expect(hasil.og.deskripsi).toBe(
      "Setiap Senin & Kamis · 19:30 WITA · Masjid Raya Makassar, Jl. Masjid Raya, Makassar",
    );
    expect(hasil.og.versi).toMatch(/^[0-9a-f]{16}$/);
  });

  it("versi kartu tetap selama datanya sama, dan berganti saat Kajian atau Tempat berubah", async () => {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al-Ikhlas" });
    const kajian = await tanamKajian(t.db, { tempatId: tempat.id, title: "Fiqih Shalat" });
    const versi = async () => (await t.anonim().bagikan.kajian({ id: kajian.id })).og.versi;

    const awal = await versi();
    // Hari berganti dan ada Perubahan per Sesi: kartu tetap sama.
    t.clock.advance(3 * 24 * 60 * 60_000);
    await tanamPerubahan(t.db, {
      lectureId: kajian.id,
      occurrenceDate: "2026-12-22",
      kind: "cancelled",
    });
    expect(await versi()).toBe(awal);

    // Usulan Edit belum ada: ubah langsung lewat tabel (seperti setelah Terverifikasi).
    await t.db
      .update(tabelKajian)
      .set({ title: "Fiqih Thaharah" })
      .where(eq(tabelKajian.id, kajian.id));
    const setelahJudul = await versi();
    expect(setelahJudul).not.toBe(awal);

    await t.db
      .update(tabelKajian)
      .set({ timing: { kind: "after_prayer", prayer: "isha" } })
      .where(eq(tabelKajian.id, kajian.id));
    const setelahJam = await versi();
    expect(setelahJam).not.toBe(setelahJudul);

    await t.db
      .update(tabelTempat)
      .set({ name: "Masjid Jami' Al-Ikhlas" })
      .where(eq(tabelTempat.id, tempat.id));
    expect(await versi()).not.toBe(setelahJam);
  });

  it("versi berganti saat Pemateri Kajian berganti", async () => {
    const tempat = await tanamTempat(t.db);
    const a = await tanamPemateri(t.db, { name: "Ahmad Fauzan" });
    const b = await tanamPemateri(t.db, { name: "Budi Santoso" });
    const satu = await tanamKajian(t.db, { tempatId: tempat.id, pemateri: [a.id] });
    const dua = await tanamKajian(t.db, { tempatId: tempat.id, pemateri: [b.id] });

    const og = async (id: string) => (await t.anonim().bagikan.kajian({ id })).og;
    expect((await og(satu.id)).kartu.subjudul).toBe("Ust. Ahmad Fauzan");
    expect((await og(satu.id)).versi).not.toBe((await og(dua.id)).versi);
  });

  it.each<{ pola: Pola; waktu: WaktuKajian; label: string; jadwal: string; sesi: string[] }>([
    {
      pola: { kind: "monthly", day: "friday", weeksOfMonth: [3, 1] },
      waktu: { kind: "fixed", time: "20:00" },
      label: "Kajian Rutin",
      jadwal: "Jumat pekan ke-1 & ke-3 · 20:00 WIB",
      sesi: ["2026-12-18", "2027-01-01"],
    },
    {
      pola: { kind: "weekly", days: ["sunday", "wednesday", "monday"] },
      waktu: { kind: "after_prayer", prayer: "maghrib" },
      label: "Kajian Rutin",
      jadwal: "Setiap Senin, Rabu & Ahad · Ba'da Maghrib",
      sesi: ["2026-12-16", "2026-12-20", "2026-12-21"],
    },
    {
      // Sudah lewat: halaman tetap bisa dibuka dan menampilkan Sesi-nya.
      pola: { kind: "one_off", date: "2026-12-05" },
      waktu: { kind: "fixed", time: "09:00" },
      label: "Kajian",
      jadwal: "Sabtu, 5 Desember 2026 · 09:00 WIB",
      sesi: ["2026-12-05"],
    },
    {
      // Pekan ke-5 Ahad pertama setelah hari ini: 31 Januari.
      pola: { kind: "monthly", day: "sunday", weeksOfMonth: [5] },
      waktu: { kind: "fixed", time: "08:00" },
      label: "Kajian Rutin",
      jadwal: "Ahad pekan ke-5 · 08:00 WIB",
      sesi: ["2027-01-31"],
    },
  ])("kartu dan Sesi untuk $jadwal", async ({ pola, waktu, label, jadwal, sesi }) => {
    const tempat = await tanamTempat(t.db, { name: "Aula Contoh", address: null });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Kajian",
      pattern: pola,
      timing: waktu,
    });

    const hasil = await t.anonim().bagikan.kajian({ id: kajian.id });

    expect(hasil.og.kartu).toMatchObject({ label, baris: [jadwal], subjudul: null, alamat: null });
    expect(hasil.og.deskripsi).toBe(`${jadwal} · Aula Contoh`);
    expect(hasil.kajian.sesi.map((s) => s.tanggal).slice(0, sesi.length)).toEqual(sesi);
  });

  it.each([
    { kasus: "Kajian Ditolak", kajian: { status: "rejected" }, tempat: {} },
    { kasus: "Kajian Berhenti", kajian: { status: "discontinued" }, tempat: {} },
    { kasus: "Tempat Ditolak", kajian: {}, tempat: { status: "rejected" } },
  ] as const)("$kasus tidak bisa dibagikan", async (k) => {
    const tempat = await tanamTempat(t.db, k.tempat);
    const kajian = await tanamKajian(t.db, { tempatId: tempat.id, ...k.kajian });

    await expect(t.anonim().bagikan.kajian({ id: kajian.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("Kajian yang tidak ada: NOT_FOUND", async () => {
    await expect(
      t.anonim().bagikan.kajian({ id: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("bagikan.tempat", () => {
  const t = useSeam1();

  it("kartu Tempat memuat jadwal Kajian yang tampil, paling banyak tiga baris", async () => {
    const tempat = await tanamTempat(t.db, {
      name: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma, Jakarta",
    });
    const kajian = (judul: string, data: Omit<Parameters<typeof tanamKajian>[1], "tempatId">) =>
      tanamKajian(t.db, { tempatId: tempat.id, title: judul, ...data });
    await kajian("Tafsir Juz 'Amma", { pattern: { kind: "weekly", days: ["tuesday"] } });
    await kajian("Bulughul Maram", {
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [2] },
      timing: { kind: "after_prayer", prayer: "fajr" },
      status: "proposed",
    });
    await kajian("Sirah Nabawiyah", { pattern: { kind: "weekly", days: ["thursday"] } });
    await kajian("Ditolak", { status: "rejected" });
    await kajian("Berhenti", { status: "discontinued" });
    await kajian("Sudah lewat", {
      pattern: { kind: "one_off", date: "2026-12-01" },
      timing: { kind: "fixed", time: "09:00" },
    });

    const { og } = await t.anonim().bagikan.tempat({ id: tempat.id });

    // Terverifikasi dulu, lalu menurut judul.
    expect(og.kartu).toEqual({
      label: "Masjid",
      judul: "Masjid Istiqlal",
      subjudul: "Jl. Taman Wijaya Kusuma, Jakarta",
      baris: [
        "Sirah Nabawiyah · Setiap Kamis · 19:30 WIB",
        "Tafsir Juz 'Amma · Setiap Selasa · 19:30 WIB",
        "Bulughul Maram · Sabtu pekan ke-2 · Ba'da Subuh",
      ],
      tempat: "Masjid Istiqlal",
      alamat: "Jl. Taman Wijaya Kusuma, Jakarta",
      terverifikasi: true,
    });
    expect(og.judul).toBe("Masjid Istiqlal · Jadwal kajian");
    expect(og.deskripsi).toBe("3 kajian · Jl. Taman Wijaya Kusuma, Jakarta");

    await kajian("Aqidah", {});
    const lebih = await t.anonim().bagikan.tempat({ id: tempat.id });
    expect(lebih.og.kartu.baris).toEqual([
      "Aqidah · Setiap Selasa · 19:30 WIB",
      "Sirah Nabawiyah · Setiap Kamis · 19:30 WIB",
      "+2 kajian lain",
    ]);
    expect(lebih.og.versi).not.toBe(og.versi);
  });

  it("Tempat tanpa Kajian tetap punya kartu", async () => {
    const tempat = await tanamTempat(t.db, {
      kind: "musalla",
      name: "Musholla Al-Huda",
      status: "proposed",
    });

    const { og } = await t.anonim().bagikan.tempat({ id: tempat.id });

    expect(og.kartu).toMatchObject({ label: "Musholla", baris: [], terverifikasi: false });
    expect(og.deskripsi).toBe("Jadwal sholat dan kajian");
  });

  it("Tempat Ditolak: NOT_FOUND", async () => {
    const tempat = await tanamTempat(t.db, { status: "rejected" });
    await expect(t.anonim().bagikan.tempat({ id: tempat.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("bagikan: Usulan akun Ditahan", () => {
  const t = useSeam1();

  it("Usulan Kajian atau Tempat milik akun Ditahan tidak bisa dibagikan dan tidak ada di kartu Tempat", async () => {
    const ditahan = fakePengguna({ ditahan: true });
    await createTestUser(t.db, ditahan);
    const usulanDitahan = { status: "proposed", proposerId: ditahan.id } as const;

    const tempatDitahan = await tanamTempat(t.db, usulanDitahan);
    const tempatBiasa = await tanamTempat(t.db);
    const kajianDiTempatDitahan = await tanamKajian(t.db, { tempatId: tempatDitahan.id });
    const kajianDitahan = await tanamKajian(t.db, {
      tempatId: tempatBiasa.id,
      title: "Kajian Ditahan",
      ...usulanDitahan,
    });
    await tanamKajian(t.db, { tempatId: tempatBiasa.id, title: "Kajian Biasa" });

    for (const id of [kajianDiTempatDitahan.id, kajianDitahan.id]) {
      await expect(t.anonim().bagikan.kajian({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await expect(t.anonim().bagikan.tempat({ id: tempatDitahan.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const { og } = await t.anonim().bagikan.tempat({ id: tempatBiasa.id });
    expect(og.kartu.baris).toEqual(["Kajian Biasa · Setiap Selasa · 19:30 WIB"]);
  });
});

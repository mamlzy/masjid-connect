import type { LectureTiming } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/seed.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, jadi pekannya Senin 14 s.d. Ahad 20 Des.

const base: { title: string; timing: LectureTiming; speakers: [] } = {
  title: "Tafsir Juz 'Amma",
  timing: { kind: "fixed", time: "19:30" },
  speakers: [],
};

describe("kajian.usulkan", () => {
  const t = useSeam1();

  it("Kajian Rutin mingguan langsung tampil sebagai Usulan di detail Tempat", async () => {
    const place = await seedPlace(t.db);

    const result = await t.user().lecture.propose({
      ...base,
      placeId: place.id,
      pattern: { kind: "weekly", days: ["wednesday", "friday"] },
      topic: "Tafsir Ibnu Katsir",
      audience: "women",
      livestreamUrl: "https://youtube.com/@masjidcontoh",
      notes: "Bawa mushaf",
    });

    expect(result.result).toBe("created");
    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures).toHaveLength(1);
    expect(detail.lectures[0]).toMatchObject({
      id: result.result === "created" ? result.lecture.id : "",
      kind: "recurring",
      title: "Tafsir Juz 'Amma",
      topic: "Tafsir Ibnu Katsir",
      audience: "women",
      livestreamUrl: "https://youtube.com/@masjidcontoh",
      notes: "Bawa mushaf",
      status: "proposed",
      pattern: { kind: "weekly", days: ["wednesday", "friday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [],
    });
    expect(detail.lectures[0]!.occurrences.map((s) => s.date)).toEqual([
      "2026-12-16",
      "2026-12-18",
    ]);
  });

  it("Kajian Rutin bulanan pekan ke-N tampil di pekan yang memuat Sesi-nya", async () => {
    const place = await seedPlace(t.db);

    await t.user().lecture.propose({
      ...base,
      placeId: place.id,
      title: "Kajian Kitab Riyadhus Shalihin",
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1, 3] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
    });

    // Sabtu 19 Des 2026 adalah Sabtu ke-3; Sabtu 2 Jan 2027 adalah Sabtu ke-1.
    const thisWeek = await t.anonymous().place.detail({ id: place.id });
    expect(thisWeek.lectures.map((k) => [k.status, k.occurrences.map((s) => s.date)])).toEqual([
      ["proposed", ["2026-12-19"]],
    ]);
    const nextWeek = await t.anonymous().place.detail({ id: place.id, date: "2026-12-22" });
    expect(nextWeek.lectures).toEqual([]);
    const earlyJanuary = await t.anonymous().place.detail({ id: place.id, date: "2027-01-02" });
    expect(earlyJanuary.lectures[0]!.occurrences.map((s) => s.date)).toEqual(["2027-01-02"]);
    expect(earlyJanuary.lectures[0]!.occurrences[0]!.estimate).toBe(true);
  });

  it("Kajian Sekali tampil di tanggalnya", async () => {
    const place = await seedPlace(t.db);

    await t.user().lecture.propose({
      ...base,
      placeId: place.id,
      title: "Tabligh Akbar",
      pattern: { kind: "one_off", date: "2026-12-27" },
      timing: { kind: "fixed", time: "08:00" },
    });

    const detail = await t.anonymous().place.detail({ id: place.id, date: "2026-12-27" });
    expect(
      detail.lectures.map((k) => [k.kind, k.status, k.occurrences.map((s) => s.date)]),
    ).toEqual([["one_off", "proposed", ["2026-12-27"]]]);
  });

  it("pengunjung yang belum login tidak bisa mengusulkan", async () => {
    const place = await seedPlace(t.db);
    await expect(
      t.anonymous().lecture.propose({
        ...base,
        placeId: place.id,
        pattern: { kind: "weekly", days: ["wednesday"] },
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("kajian.usulkan: validasi", () => {
  const t = useSeam1();

  it.each([
    ["judul kosong", { title: "  " }, "Judul wajib diisi"],
    ["tanpa hari", { pattern: { kind: "weekly", days: [] } }, "Pilih minimal satu hari"],
    [
      "tanpa pekan",
      { pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [] } },
      "Pilih minimal satu pekan",
    ],
    [
      "pekan ke-6",
      { pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [6] } },
      "Pekan ke-N hanya 1 sampai 5",
    ],
    ["jam tidak valid", { timing: { kind: "fixed", time: "25:00" } }, "Jam tidak valid"],
    ["link live bukan URL", { livestreamUrl: "youtube" }, "Link live harus berupa URL"],
    [
      "nama Pemateri baru kosong",
      { speakers: [{ new: { name: " ", honorific: "Ustadz" } }] },
      "Nama Pemateri wajib diisi",
    ],
  ])("%s", async (_, update, message) => {
    const place = await seedPlace(t.db);
    await expect(
      t.user().lecture.propose({
        ...base,
        placeId: place.id,
        pattern: { kind: "weekly", days: ["wednesday"] },
        ...(update as object),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message });
  });

  it("Kajian Sekali tidak boleh bertanggal lampau (menurut tanggal di Tempat)", async () => {
    const place = await seedPlace(t.db);
    const user = t.user();
    const oneOff = (date: string) => ({
      ...base,
      placeId: place.id,
      pattern: { kind: "one_off" as const, date },
    });

    await expect(user.lecture.propose(oneOff("2026-12-14"))).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Tanggal sudah lewat",
    });
    expect((await user.lecture.propose(oneOff("2026-12-15"))).result).toBe("created");
  });

  it("Tempat yang tidak ada ditolak", async () => {
    await expect(
      t.user().lecture.propose({
        ...base,
        placeId: "00000000-0000-4000-8000-000000000000",
        pattern: { kind: "weekly", days: ["wednesday"] },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Tempat tidak ditemukan" });
  });
});

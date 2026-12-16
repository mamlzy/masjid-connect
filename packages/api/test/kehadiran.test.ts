import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedException, seedPlace } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

async function tuesdayThursdayLecture(t: ReturnType<typeof useSeam1>) {
  const place = await seedPlace(t.db, { name: "Istiqlal" });
  return seedLecture(t.db, {
    placeId: place.id,
    title: "Tafsir Juz 'Amma",
    pattern: { kind: "weekly", days: ["monday", "tuesday", "thursday"] },
    timing: { kind: "fixed", time: "19:30" },
  });
}

describe("kehadiran: catat dan batal", () => {
  const t = useSeam1();

  it("ditolak untuk Sesi yang belum dimulai, bisa setelah Sesi dimulai", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();

    // Kamis depan, dan Selasa 19:30 saat jam baru 19:00.
    await expect(
      aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-17" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-15" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await aisyah.attendance.history()).toEqual([]);

    t.clock.set("2026-12-15T19:45:00+07:00"); // Sesi sedang berlangsung
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-15" });
    expect((await aisyah.attendance.history()).map((k) => k.date)).toEqual(["2026-12-15"]);
  });

  it("bisa dicatat untuk Sesi yang sudah lewat, tampil di Kajianku, lalu dibatalkan", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();
    await aisyah.follow.add({ kind: "place", id: lecture.placeId });

    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" });
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" }); // dua kali: tetap satu

    expect(await aisyah.attendance.history()).toEqual([
      {
        date: "2026-12-14",
        lecture: { id: lecture.id, title: "Tafsir Juz 'Amma" },
        place: { id: lecture.placeId, name: "Istiqlal" },
        recordedAt: "2026-12-15T12:00:00.000Z",
      },
    ]);
    const attendInMyLectures = async () =>
      (await aisyah.myLectures.week({})).days
        .flatMap((h) => h.groups.flatMap((k) => k.occurrences))
        .filter((s) => s.attended)
        .map((s) => s.occurrence.date);
    expect(await attendInMyLectures()).toEqual(["2026-12-14"]);

    await aisyah.attendance.cancelled({ lectureId: lecture.id, date: "2026-12-14" });
    expect(await aisyah.attendance.history()).toEqual([]);
    expect(await attendInMyLectures()).toEqual([]);
  });

  it("riwayat urut dari Sesi terbaru", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();

    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-08" });
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" });
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-10" });

    expect((await aisyah.attendance.history()).map((k) => k.date)).toEqual([
      "2026-12-14",
      "2026-12-10",
      "2026-12-08",
    ]);
  });

  it("ditolak untuk tanggal tanpa Sesi atau Sesi yang libur", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-14",
      kind: "cancelled",
    });
    const aisyah = t.user();

    await expect(
      aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-13" }), // Ahad
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("Kajian yang tidak ada ditolak", async () => {
    await expect(
      t.user().attendance.record({
        lectureId: "00000000-0000-4000-8000-000000000000",
        date: "2026-12-14",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("kehadiran: riwayat hanya untuk pemiliknya", () => {
  const t = useSeam1();

  it("Pengguna lain dan pengunjung anonim tidak melihat Kehadiran orang lain", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" });

    expect(await t.user().attendance.history()).toEqual([]);
    await expect(t.anonymous().attendance.history()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(
      t.anonymous().attendance.record({ lectureId: lecture.id, date: "2026-12-14" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await aisyah.attendance.history()).toHaveLength(1);
  });

  it("membatalkan hanya menghapus Kehadiran milik sendiri", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" });

    await t.user().attendance.cancelled({ lectureId: lecture.id, date: "2026-12-14" });

    expect(await aisyah.attendance.history()).toHaveLength(1);
  });
});

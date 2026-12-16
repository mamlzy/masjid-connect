import type { LectureTiming } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB, so the week is Monday 14 to Sunday 20 Dec.

const base: { title: string; timing: LectureTiming; speakers: [] } = {
  title: "Tafsir Juz 'Amma",
  timing: { kind: "fixed", time: "19:30" },
  speakers: [],
};

describe("lecture.propose", () => {
  const t = useSeam1();

  it("a weekly Recurring Lecture shows right away as Proposed in the Place detail", async () => {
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
    expect(detail.lectures[0]!.occurrences.map((occurrence) => occurrence.date)).toEqual([
      "2026-12-16",
      "2026-12-18",
    ]);
  });

  it("a monthly Nth-week Recurring Lecture shows in the weeks that hold its Occurrences", async () => {
    const place = await seedPlace(t.db);

    await t.user().lecture.propose({
      ...base,
      placeId: place.id,
      title: "Kajian Kitab Riyadhus Shalihin",
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1, 3] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
    });

    // Saturday 19 Dec 2026 is the 3rd Saturday; Saturday 2 Jan 2027 is the 1st.
    const thisWeek = await t.anonymous().place.detail({ id: place.id });
    expect(
      thisWeek.lectures.map((lecture) => [
        lecture.status,
        lecture.occurrences.map((occurrence) => occurrence.date),
      ]),
    ).toEqual([["proposed", ["2026-12-19"]]]);
    const nextWeek = await t.anonymous().place.detail({ id: place.id, date: "2026-12-22" });
    expect(nextWeek.lectures).toEqual([]);
    const earlyJanuary = await t.anonymous().place.detail({ id: place.id, date: "2027-01-02" });
    expect(earlyJanuary.lectures[0]!.occurrences.map((occurrence) => occurrence.date)).toEqual([
      "2027-01-02",
    ]);
    expect(earlyJanuary.lectures[0]!.occurrences[0]!.estimate).toBe(true);
  });

  it("a One-off Lecture shows on its date", async () => {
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
      detail.lectures.map((lecture) => [
        lecture.kind,
        lecture.status,
        lecture.occurrences.map((occurrence) => occurrence.date),
      ]),
    ).toEqual([["one_off", "proposed", ["2026-12-27"]]]);
  });

  it("a visitor who is not signed in cannot propose", async () => {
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

describe("lecture.propose: validation", () => {
  const t = useSeam1();

  it.each([
    ["empty title", { title: "  " }, "Judul wajib diisi"],
    ["no days", { pattern: { kind: "weekly", days: [] } }, "Pilih minimal satu hari"],
    [
      "no weeks",
      { pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [] } },
      "Pilih minimal satu pekan",
    ],
    [
      "6th week",
      { pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [6] } },
      "Pekan ke-N hanya 1 sampai 5",
    ],
    ["invalid time", { timing: { kind: "fixed", time: "25:00" } }, "Jam tidak valid"],
    ["livestream link is not a URL", { livestreamUrl: "youtube" }, "Link live harus berupa URL"],
    [
      "empty new Speaker name",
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

  it("a One-off Lecture cannot be dated in the past (by the date at the Place)", async () => {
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

  it("rejects a Place that does not exist", async () => {
    await expect(
      t.user().lecture.propose({
        ...base,
        placeId: "00000000-0000-4000-8000-000000000000",
        pattern: { kind: "weekly", days: ["wednesday"] },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Tempat tidak ditemukan" });
  });
});

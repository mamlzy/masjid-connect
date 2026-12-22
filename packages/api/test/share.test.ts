import { lectures as lecturesTable, places as placesTable } from "@workspace/db";
import type { Pattern, LectureTiming } from "@workspace/schedule";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { fakeUser } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";
import { createTestUser } from "./support/test-user.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.

describe("share.lecture", () => {
  const t = useSeam1();

  it("returns the Lecture, Place, upcoming Occurrences and preview card content", async () => {
    const place = await seedPlace(t.db, {
      name: "Masjid Raya Makassar",
      address: "Jl. Masjid Raya, Makassar",
      location: { x: 119.4221, y: -5.1365 },
      timeZone: "WITA",
    });
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const hasan = await seedSpeaker(t.db, { name: "Hasan Basri", honorific: null });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["thursday", "monday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [fauzan.id, hasan.id],
    });

    const result = await t.anonymous().share.lecture({ id: lecture.id });

    expect(result.lecture.id).toBe(lecture.id);
    expect(result.lecture.title).toBe("Tafsir Juz 'Amma");
    expect(result.place).toMatchObject({
      id: place.id,
      name: "Masjid Raya Makassar",
      address: "Jl. Masjid Raya, Makassar",
      timeZone: "WITA",
    });
    expect(result.today).toBe("2026-12-15");
    // Four weeks ahead from today (WITA Place): Thursday 17 to Monday 11 Jan.
    expect(result.lecture.occurrences.map((occurrence) => occurrence.date)).toEqual([
      "2026-12-17",
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
      "2026-12-31",
      "2027-01-04",
      "2027-01-07",
      "2027-01-11",
    ]);
    expect(result.og.card).toEqual({
      label: "Kajian Rutin",
      title: "Tafsir Juz 'Amma",
      subtitle: "Ust. Ahmad Fauzan, Hasan Basri",
      lines: ["Setiap Senin & Kamis · 19:30 WITA"],
      place: "Masjid Raya Makassar",
      address: "Jl. Masjid Raya, Makassar",
      verified: true,
    });
    expect(result.og.title).toBe("Tafsir Juz 'Amma · Ust. Ahmad Fauzan, Hasan Basri");
    expect(result.og.description).toBe(
      "Setiap Senin & Kamis · 19:30 WITA · Masjid Raya Makassar, Jl. Masjid Raya, Makassar",
    );
    expect(result.og.version).toMatch(/^[0-9a-f]{16}$/);
  });

  it("the card version stays while the data is the same, and changes when the Lecture or Place changes", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Al-Ikhlas" });
    const lecture = await seedLecture(t.db, { placeId: place.id, title: "Fiqih Shalat" });
    const version = async () => (await t.anonymous().share.lecture({ id: lecture.id })).og.version;

    const start = await version();
    // The day changes and there is a per-Occurrence Exception: the card stays the same.
    t.clock.advance(3 * 24 * 60 * 60_000);
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-22",
      kind: "cancelled",
    });
    expect(await version()).toBe(start);

    // No Edit Proposal yet: change it directly in the table (as after it is Verified).
    await t.db
      .update(lecturesTable)
      .set({ title: "Fiqih Thaharah" })
      .where(eq(lecturesTable.id, lecture.id));
    const afterTitle = await version();
    expect(afterTitle).not.toBe(start);

    await t.db
      .update(lecturesTable)
      .set({ timing: { kind: "after_prayer", prayer: "isha" } })
      .where(eq(lecturesTable.id, lecture.id));
    const afterTime = await version();
    expect(afterTime).not.toBe(afterTitle);

    await t.db
      .update(placesTable)
      .set({ name: "Masjid Jami' Al-Ikhlas" })
      .where(eq(placesTable.id, place.id));
    expect(await version()).not.toBe(afterTime);
  });

  it("the version changes when the Lecture's Speakers change", async () => {
    const place = await seedPlace(t.db);
    const a = await seedSpeaker(t.db, { name: "Ahmad Fauzan" });
    const b = await seedSpeaker(t.db, { name: "Budi Santoso" });
    const one = await seedLecture(t.db, { placeId: place.id, speakers: [a.id] });
    const two = await seedLecture(t.db, { placeId: place.id, speakers: [b.id] });

    const og = async (id: string) => (await t.anonymous().share.lecture({ id })).og;
    expect((await og(one.id)).card.subtitle).toBe("Ust. Ahmad Fauzan");
    expect((await og(one.id)).version).not.toBe((await og(two.id)).version);
  });

  it.each<{
    pattern: Pattern;
    timing: LectureTiming;
    label: string;
    schedule: string;
    occurrences: string[];
  }>([
    {
      pattern: { kind: "monthly", day: "friday", weeksOfMonth: [3, 1] },
      timing: { kind: "fixed", time: "20:00" },
      label: "Kajian Rutin",
      schedule: "Jumat pekan ke-1 & ke-3 · 20:00 WIB",
      occurrences: ["2026-12-18", "2027-01-01"],
    },
    {
      pattern: { kind: "weekly", days: ["sunday", "wednesday", "monday"] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
      label: "Kajian Rutin",
      schedule: "Setiap Senin, Rabu & Ahad · Ba'da Maghrib",
      occurrences: ["2026-12-16", "2026-12-20", "2026-12-21"],
    },
    {
      // Already past: the page still opens and shows its Occurrence.
      pattern: { kind: "one_off", date: "2026-12-05" },
      timing: { kind: "fixed", time: "09:00" },
      label: "Kajian",
      schedule: "Sabtu, 5 Desember 2026 · 09:00 WIB",
      occurrences: ["2026-12-05"],
    },
    {
      // The first 5th-week Sunday after today: 31 January.
      pattern: { kind: "monthly", day: "sunday", weeksOfMonth: [5] },
      timing: { kind: "fixed", time: "08:00" },
      label: "Kajian Rutin",
      schedule: "Ahad pekan ke-5 · 08:00 WIB",
      occurrences: ["2027-01-31"],
    },
  ])(
    "card and Occurrences for $schedule",
    async ({ pattern, timing, label, schedule, occurrences }) => {
      const place = await seedPlace(t.db, { name: "Aula Contoh", address: null });
      const lecture = await seedLecture(t.db, {
        placeId: place.id,
        title: "Kajian",
        pattern,
        timing,
      });

      const result = await t.anonymous().share.lecture({ id: lecture.id });

      expect(result.og.card).toMatchObject({
        label,
        lines: [schedule],
        subtitle: null,
        address: null,
      });
      expect(result.og.description).toBe(`${schedule} · Aula Contoh`);
      expect(
        result.lecture.occurrences
          .map((occurrence) => occurrence.date)
          .slice(0, occurrences.length),
      ).toEqual(occurrences);
    },
  );

  it.each([
    { testCase: "a Rejected Lecture", lecture: { status: "rejected" }, place: {} },
    { testCase: "a Discontinued Lecture", lecture: { status: "discontinued" }, place: {} },
    { testCase: "a Rejected Place", lecture: {}, place: { status: "rejected" } },
  ] as const)("$testCase cannot be shared", async (example) => {
    const place = await seedPlace(t.db, example.place);
    const lecture = await seedLecture(t.db, { placeId: place.id, ...example.lecture });

    await expect(t.anonymous().share.lecture({ id: lecture.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("a Lecture that does not exist: NOT_FOUND", async () => {
    await expect(
      t.anonymous().share.lecture({ id: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("share.lecture: a Proposal is confirmed on its own page", () => {
  const t = useSeam1();

  /** A One-off Lecture three weeks away, so it is not in the Place page's current week. */
  async function proposeFarLecture(proposer = t.user()) {
    const place = await seedPlace(t.db);
    const result = await proposer.lecture.propose({
      placeId: place.id,
      title: "Tabligh Akbar",
      pattern: { kind: "one_off", date: "2027-01-05" },
      timing: { kind: "fixed", time: "09:00" },
      speakers: [],
    });
    if (result.result !== "created") throw new Error("duplicate");
    return result.lecture.id;
  }

  it("the page opens right after the Proposal, and the proposer waits for Confirmations", async () => {
    const proposer = t.user();
    const id = await proposeFarLecture(proposer);

    const page = await proposer.share.lecture({ id });
    expect(page.lecture.status).toBe("proposed");
    expect(page.lecture.occurrences.map((occurrence) => occurrence.date)).toEqual(["2027-01-05"]);
    expect(await proposer.confirmation.view({ kind: "lecture", ids: [id] })).toMatchObject([
      { status: "proposed", correct: 0, incorrect: 0, myProposal: true },
    ]);
  });

  it("the page turns Verified at the third correct Confirmation", async () => {
    const id = await proposeFarLecture();
    const status = async () => (await t.anonymous().share.lecture({ id })).lecture.status;

    await t.user().confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });
    await t.user().confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });
    expect(await status()).toBe("proposed");
    await t.user().confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });
    expect(await status()).toBe("verified");
  });

  it("the voter whose Confirmation makes it Rejected is told so; the page is gone afterwards", async () => {
    const id = await proposeFarLecture();
    const reject = () =>
      t.user().confirmation.give({ kind: "lecture", id, value: "incorrect", revision: 0 });

    await reject();
    await reject();
    expect(await reject()).toMatchObject({ status: "rejected", incorrect: 3 });
    await expect(t.anonymous().share.lecture({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("share.place", () => {
  const t = useSeam1();

  it("the Place card holds the schedules of visible Lectures, at most three lines", async () => {
    const place = await seedPlace(t.db, {
      name: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma, Jakarta",
    });
    const lecture = (title: string, data: Omit<Parameters<typeof seedLecture>[1], "placeId">) =>
      seedLecture(t.db, { placeId: place.id, title, ...data });
    await lecture("Tafsir Juz 'Amma", { pattern: { kind: "weekly", days: ["tuesday"] } });
    await lecture("Bulughul Maram", {
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [2] },
      timing: { kind: "after_prayer", prayer: "fajr" },
      status: "proposed",
    });
    await lecture("Sirah Nabawiyah", { pattern: { kind: "weekly", days: ["thursday"] } });
    await lecture("Ditolak", { status: "rejected" });
    await lecture("Berhenti", { status: "discontinued" });
    await lecture("Sudah lewat", {
      pattern: { kind: "one_off", date: "2026-12-01" },
      timing: { kind: "fixed", time: "09:00" },
    });

    const { og } = await t.anonymous().share.place({ id: place.id });

    // Verified first, then by title.
    expect(og.card).toEqual({
      label: "Masjid",
      title: "Masjid Istiqlal",
      subtitle: "Jl. Taman Wijaya Kusuma, Jakarta",
      lines: [
        "Sirah Nabawiyah · Setiap Kamis · 19:30 WIB",
        "Tafsir Juz 'Amma · Setiap Selasa · 19:30 WIB",
        "Bulughul Maram · Sabtu pekan ke-2 · Ba'da Subuh",
      ],
      place: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma, Jakarta",
      verified: true,
    });
    expect(og.title).toBe("Masjid Istiqlal · Jadwal kajian");
    expect(og.description).toBe("3 kajian · Jl. Taman Wijaya Kusuma, Jakarta");

    await lecture("Aqidah", {});
    const more = await t.anonymous().share.place({ id: place.id });
    expect(more.og.card.lines).toEqual([
      "Aqidah · Setiap Selasa · 19:30 WIB",
      "Sirah Nabawiyah · Setiap Kamis · 19:30 WIB",
      "+2 kajian lain",
    ]);
    expect(more.og.version).not.toBe(og.version);
  });

  it("a Place without Lectures still has a card", async () => {
    const place = await seedPlace(t.db, {
      kind: "musalla",
      name: "Musholla Al-Huda",
      status: "proposed",
    });

    const { og } = await t.anonymous().share.place({ id: place.id });

    expect(og.card).toMatchObject({ label: "Musholla", lines: [], verified: false });
    expect(og.description).toBe("Jadwal sholat dan kajian");
  });

  it("a Rejected Place: NOT_FOUND", async () => {
    const place = await seedPlace(t.db, { status: "rejected" });
    await expect(t.anonymous().share.place({ id: place.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("share: Proposals from On Hold accounts", () => {
  const t = useSeam1();

  it("Proposed Lectures or Places from On Hold accounts cannot be shared and are not on the Place card", async () => {
    const onHold = fakeUser({ onHold: true });
    await createTestUser(t.db, onHold);
    const onHoldProposal = { status: "proposed", proposerId: onHold.id } as const;

    const onHoldPlace = await seedPlace(t.db, onHoldProposal);
    const regularPlace = await seedPlace(t.db);
    const lectureAtOnHoldPlace = await seedLecture(t.db, { placeId: onHoldPlace.id });
    const onHoldLecture = await seedLecture(t.db, {
      placeId: regularPlace.id,
      title: "Kajian Ditahan",
      ...onHoldProposal,
    });
    await seedLecture(t.db, { placeId: regularPlace.id, title: "Kajian Biasa" });

    for (const id of [lectureAtOnHoldPlace.id, onHoldLecture.id]) {
      await expect(t.anonymous().share.lecture({ id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    }
    await expect(t.anonymous().share.place({ id: onHoldPlace.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const { og } = await t.anonymous().share.place({ id: regularPlace.id });
    expect(og.card.lines).toEqual(["Kajian Biasa · Setiap Selasa · 19:30 WIB"]);
  });
});

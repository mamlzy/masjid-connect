import { describe, expect, it } from "vitest";

import { fakeUser } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";
import { createTestUser } from "./support/test-user.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB, so the week is Monday 14 to Sunday 20 Dec.

describe("speaker.profile", () => {
  const t = useSeam1();

  it("shows honorific, aliases, official links and this week's Occurrences at every Place", async () => {
    const uah = await seedSpeaker(t.db, {
      name: "Adi Hidayat",
      honorific: "Ustadz",
      aliases: ["UAH"],
      links: ["https://www.youtube.com/@AdiHidayatOfficial"],
      status: "verified",
    });
    const istiqlal = await seedPlace(t.db, { name: "Masjid Istiqlal" });
    const makassar = await seedPlace(t.db, {
      name: "Masjid Al-Markaz Al-Islami",
      kind: "mosque",
      location: { x: 119.4269, y: -5.1347 },
      timeZone: "WITA",
    });
    const tafsir = await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Tafsir Al-Qur'an",
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [uah.id],
    });
    const tabligh = await seedLecture(t.db, {
      placeId: makassar.id,
      title: "Tabligh Akbar",
      pattern: { kind: "one_off", date: "2026-12-19" },
      timing: { kind: "fixed", time: "08:00" },
      speakers: [uah.id],
    });
    // Outside this week: not included.
    await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Tabligh Tahun Baru",
      pattern: { kind: "one_off", date: "2026-12-31" },
      speakers: [uah.id],
    });

    const profile = await t.anonymous().speaker.profile({ id: uah.id });

    expect(profile).toMatchObject({
      id: uah.id,
      name: "Adi Hidayat",
      honorific: "Ustadz",
      gender: "male",
      status: "verified",
      alias: ["UAH"],
      links: ["https://www.youtube.com/@AdiHidayatOfficial"],
      today: "2026-12-15",
      week: expect.arrayContaining([{ date: "2026-12-14", day: "monday" }]),
    });
    expect(
      profile.lectures.map((lecture) => ({
        id: lecture.id,
        place: lecture.place.name,
        occurrences: lecture.occurrences.map(
          (occurrence) => `${occurrence.date} ${occurrence.startTime}`,
        ),
      })),
    ).toEqual([
      { id: tafsir.id, place: "Masjid Istiqlal", occurrences: ["2026-12-17 19:30"] },
      { id: tabligh.id, place: "Masjid Al-Markaz Al-Islami", occurrences: ["2026-12-19 08:00"] },
    ]);
    expect(profile.lectures[1]!.place).toEqual({
      id: makassar.id,
      name: "Masjid Al-Markaz Al-Islami",
      kind: "mosque",
      timeZone: "WITA",
      location: { lng: 119.4269, lat: -5.1347 },
    });
  });

  it("applies Exceptions: cancelled, substituted, and substituting for another Speaker", async () => {
    const place = await seedPlace(t.db);
    const uah = await seedSpeaker(t.db, { name: "Adi Hidayat" });
    const other = await seedSpeaker(t.db, { name: "Khalid Basalamah" });
    const recurring = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir",
      pattern: { kind: "weekly", days: ["monday", "wednesday", "friday"] },
      speakers: [uah.id],
    });
    // Another Speaker's Lecture that UAH covers this Saturday.
    const othersOwn = await seedLecture(t.db, {
      placeId: place.id,
      title: "Fiqih",
      pattern: { kind: "weekly", days: ["thursday", "saturday"] },
      speakers: [other.id],
    });
    await seedException(t.db, {
      lectureId: recurring.id,
      occurrenceDate: "2026-12-16",
      kind: "cancelled",
    });
    await seedException(t.db, {
      lectureId: recurring.id,
      occurrenceDate: "2026-12-18",
      kind: "speaker_changed",
      speakerIds: [other.id],
    });
    await seedException(t.db, {
      lectureId: othersOwn.id,
      occurrenceDate: "2026-12-19",
      kind: "speaker_changed",
      speakerIds: [uah.id],
      status: "verified",
    });
    // A Rejected Exception does not apply.
    await seedException(t.db, {
      lectureId: recurring.id,
      occurrenceDate: "2026-12-14",
      kind: "cancelled",
      status: "rejected",
    });

    const profile = await t.anonymous().speaker.profile({ id: uah.id });

    expect(
      profile.lectures.flatMap((lecture) =>
        lecture.occurrences.map((occurrence) => ({
          title: lecture.title,
          date: occurrence.date,
          cancelled: occurrence.cancelled,
          speakers: occurrence.speakers.map((speaker) => speaker.name),
          original: occurrence.originalSpeakers?.map((speaker) => speaker.name) ?? null,
        })),
      ),
    ).toEqual([
      {
        title: "Tafsir",
        date: "2026-12-14",
        cancelled: false,
        speakers: ["Adi Hidayat"],
        original: null,
      },
      {
        title: "Tafsir",
        date: "2026-12-16",
        cancelled: true,
        speakers: ["Adi Hidayat"],
        original: null,
      },
      {
        title: "Tafsir",
        date: "2026-12-18",
        cancelled: false,
        speakers: ["Khalid Basalamah"],
        original: ["Adi Hidayat"],
      },
      {
        title: "Fiqih",
        date: "2026-12-19",
        cancelled: false,
        speakers: ["Adi Hidayat"],
        original: ["Khalid Basalamah"],
      },
    ]);
  });
});

describe("speaker.profile: hidden data", () => {
  const t = useSeam1();

  async function onHoldAccount() {
    const onHold = fakeUser({ onHold: true });
    await createTestUser(t.db, onHold);
    return onHold.id;
  }

  it("NOT_FOUND for a Speaker that does not exist, is merged into a Rejected Speaker, or is proposed by an On Hold account", async () => {
    const target = await seedSpeaker(t.db, { name: "Adi Hidayat", status: "rejected" });
    const merged = await seedSpeaker(t.db, { name: "UAH", mergedIntoId: target.id });
    const onHoldProposal = await seedSpeaker(t.db, {
      name: "Nama Palsu",
      status: "proposed",
      proposerId: await onHoldAccount(),
    });

    for (const id of [crypto.randomUUID(), merged.id, onHoldProposal.id]) {
      await expect(t.anonymous().speaker.profile({ id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    }
  });

  it("hides Lectures that are Rejected, Discontinued, at Rejected Places, or proposed by On Hold accounts", async () => {
    const proposerOnHold = await onHoldAccount();
    const uah = await seedSpeaker(t.db, { name: "Adi Hidayat" });
    const place = await seedPlace(t.db);
    const rejectedPlace = await seedPlace(t.db, { status: "rejected" });
    const onHoldPlace = await seedPlace(t.db, {
      status: "proposed",
      proposerId: proposerOnHold,
    });
    const visible = await seedLecture(t.db, { placeId: place.id, speakers: [uah.id] });
    await seedLecture(t.db, { placeId: place.id, status: "rejected", speakers: [uah.id] });
    await seedLecture(t.db, { placeId: place.id, status: "discontinued", speakers: [uah.id] });
    await seedLecture(t.db, { placeId: rejectedPlace.id, speakers: [uah.id] });
    await seedLecture(t.db, { placeId: onHoldPlace.id, speakers: [uah.id] });
    await seedLecture(t.db, {
      placeId: place.id,
      status: "proposed",
      proposerId: proposerOnHold,
      speakers: [uah.id],
    });
    // A cancellation from an On Hold account is not applied.
    await seedException(t.db, {
      lectureId: visible.id,
      occurrenceDate: "2026-12-15",
      kind: "cancelled",
      proposerId: proposerOnHold,
    });

    const profile = await t.anonymous().speaker.profile({ id: uah.id });

    expect(profile.lectures.map((lecture) => lecture.id)).toEqual([visible.id]);
    expect(profile.lectures[0]!.occurrences).toEqual([
      expect.objectContaining({ date: "2026-12-15", cancelled: false, exceptions: [] }),
    ]);
  });
});

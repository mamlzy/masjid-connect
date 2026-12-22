import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedPlace } from "./support/seed.ts";

type Client = RouterClient<AppRouter>;

// Default test clock: Tuesday 2026-12-15 19:00 WIB. Sample Lecture: every Wednesday 19:30.
const WEDNESDAY = "2026-12-16";

describe("exception.record", () => {
  const t = useSeam1();

  async function prepare() {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const ustadz = await seedSpeaker(t.db, { name: "Ahmad Fauzan" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
      speakers: [ustadz.id],
    });
    return { place, ustadz, lecture };
  }

  /** A User with one Proposed Lecture approved by an Admin. */
  async function trustedUser(
    placeId: string,
    account?: Parameters<typeof t.user>[0],
  ): Promise<Client> {
    const client = t.user(account);
    const result = await client.lecture.propose({
      placeId,
      title: "Kajian Lain",
      pattern: { kind: "weekly", days: ["saturday"] },
      timing: { kind: "fixed", time: "08:00" },
      speakers: [],
      notDuplicate: true,
    });
    if (result.result !== "created") throw new Error("duplicate");
    await t.admin().admin.queue.decide({
      kind: "lecture",
      id: result.lecture.id,
      decision: "approve",
      revision: 0,
    });
    return client;
  }

  const occurrenceAt = async (placeId: string, lectureId: string, date = WEDNESDAY) => {
    const detail = await t.anonymous().place.detail({ id: placeId, date });
    return detail.lectures
      .find((lecture) => lecture.id === lectureId)
      ?.occurrences.find((occurrence) => occurrence.date === date);
  };

  it("rejects a User with no Verified Proposal yet", async () => {
    const { lecture } = await prepare();
    await expect(
      t.user().exception.record({ lectureId: lecture.id, date: WEDNESDAY, kind: "cancelled" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Perubahan bisa dicatat setelah minimal satu Usulanmu Terverifikasi",
    });
    await expect(
      t.anonymous().exception.record({ lectureId: lecture.id, date: WEDNESDAY, kind: "cancelled" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("a Proposal that is still pending is not enough", async () => {
    const { place, lecture } = await prepare();
    const client = t.user();
    await client.lecture.propose({
      placeId: place.id,
      title: "Kajian Lain",
      pattern: { kind: "weekly", days: ["saturday"] },
      timing: { kind: "fixed", time: "08:00" },
      speakers: [],
      notDuplicate: true,
    });
    await expect(
      client.exception.record({ lectureId: lecture.id, date: WEDNESDAY, kind: "cancelled" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("a cancellation shows on the Occurrence right away as community info", async () => {
    const { place, lecture } = await prepare();
    const client = await trustedUser(place.id);
    const result = await client.exception.record({
      lectureId: lecture.id,
      date: WEDNESDAY,
      kind: "cancelled",
    });
    expect(result).toMatchObject({ result: "recorded" });
    expect(await occurrenceAt(place.id, lecture.id)).toMatchObject({
      cancelled: true,
      changed: true,
      exceptions: [{ id: result.exception.id, kind: "cancelled", status: "proposed" }],
    });
  });

  it("rejects Occurrences in the past or more than 30 days ahead (fake clock)", async () => {
    const { place, lecture } = await prepare();
    const client = await trustedUser(place.id);
    const record = (date: string) =>
      client.exception.record({ lectureId: lecture.id, date, kind: "cancelled" });

    await expect(record("2026-12-09")).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Sesi ini sudah lewat",
    });
    // Wednesday 2027-01-20 = 36 days away; Wednesday 2027-01-13 = 29 days away.
    await expect(record("2027-01-20")).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Perubahan hanya bisa dicatat untuk Sesi dalam 30 hari ke depan",
    });
    await expect(record("2027-01-13")).resolves.toMatchObject({ result: "recorded" });
    await expect(record("2026-12-17")).rejects.toMatchObject({
      message: "Tidak ada Sesi pada tanggal ini",
    });

    // Wednesday 19:45: today's Occurrence has already started.
    t.clock.set("2026-12-16T19:45:00+07:00");
    await expect(record(WEDNESDAY)).rejects.toMatchObject({ message: "Sesi ini sudah lewat" });
    // A month later, the 2027-01-20 Occurrence is within range.
    t.clock.set("2026-12-30T10:00:00+07:00");
    await expect(record("2027-01-20")).resolves.toMatchObject({ result: "recorded" });
  });

  it("a speaker change shows the substitutes (including new Speakers) and the original Speakers", async () => {
    const { place, lecture, ustadz } = await prepare();
    const replacement = await seedSpeaker(t.db, { name: "Budi Santoso", status: "verified" });
    const client = await trustedUser(place.id);
    await client.exception.record({
      lectureId: lecture.id,
      date: WEDNESDAY,
      kind: "speaker_changed",
      speakers: [{ id: replacement.id }, { new: { name: "Hasan", honorific: "Ustadz" } }],
    });
    const occurrence = await occurrenceAt(place.id, lecture.id);
    expect(occurrence?.speakers.map((speaker) => [speaker.name, speaker.status])).toEqual([
      ["Budi Santoso", "verified"],
      ["Hasan", "proposed"],
    ]);
    expect(occurrence?.originalSpeakers?.map((speaker) => speaker.id)).toEqual([ustadz.id]);
    expect(occurrence?.exceptions).toMatchObject([{ kind: "speaker_changed", status: "proposed" }]);
  });

  it("a time change moves the Occurrence to the new time", async () => {
    const { place, lecture } = await prepare();
    const client = await trustedUser(place.id);
    await expect(
      client.exception.record({
        lectureId: lecture.id,
        date: WEDNESDAY,
        kind: "time_changed",
        time: "19:30",
      }),
    ).rejects.toMatchObject({ message: "Jam baru sama dengan jadwal biasanya" });
    await client.exception.record({
      lectureId: lecture.id,
      date: WEDNESDAY,
      kind: "time_changed",
      time: "20:15",
    });
    expect(await occurrenceAt(place.id, lecture.id)).toMatchObject({
      startTime: "20:15",
      start: "2026-12-16T13:15:00.000Z",
      exceptions: [{ kind: "time_changed", status: "proposed" }],
    });
  });

  it("a Lecture that is not visible cannot get an Exception", async () => {
    const { place } = await prepare();
    const rejected = await seedLecture(t.db, { placeId: place.id, status: "rejected" });
    const client = await trustedUser(place.id);
    await expect(
      client.exception.record({ lectureId: rejected.id, date: "2026-12-22", kind: "cancelled" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("the same Exception is not recorded twice", async () => {
    const { place, lecture } = await prepare();
    const a = await trustedUser(place.id);
    const b = await trustedUser(place.id);
    const fields = { lectureId: lecture.id, date: WEDNESDAY, kind: "cancelled" } as const;
    const first = await a.exception.record(fields);
    expect(await b.exception.record(fields)).toEqual({
      result: "already_exists",
      exception: first.exception,
    });
    expect((await occurrenceAt(place.id, lecture.id))?.exceptions).toHaveLength(1);
    expect((await b.proposal.quota()).used).toBe(1); // only their Proposed Lecture
  });

  it("uses the daily Proposal limit", async () => {
    const { place, lecture } = await prepare();
    // Account is 1 hour old: limit of 5 Proposals per day.
    const client = await trustedUser(place.id, {
      createdAt: new Date("2026-12-15T18:00:00+07:00"),
    });
    expect((await client.proposal.quota()).used).toBe(1);
    await client.exception.record({ lectureId: lecture.id, date: WEDNESDAY, kind: "cancelled" });
    expect((await client.proposal.quota()).used).toBe(2);

    // Lecture + cancellation + three time changes = 5; the sixth is rejected.
    const wednesday = ["2026-12-23", "2026-12-30", "2027-01-06"];
    for (const date of wednesday) {
      await client.exception.record({
        lectureId: lecture.id,
        date,
        kind: "time_changed",
        time: "20:00",
      });
    }
    await expect(
      client.exception.record({
        lectureId: lecture.id,
        date: "2027-01-13",
        kind: "time_changed",
        time: "20:00",
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("mayRecord tells the form whether the User may record yet", async () => {
    const { place } = await prepare();
    expect(await t.user().exception.mayRecord()).toEqual({
      allowed: false,
      reason: "Perubahan bisa dicatat setelah minimal satu Usulanmu Terverifikasi",
    });
    const client = await trustedUser(place.id);
    expect(await client.exception.mayRecord()).toEqual({ allowed: true, reason: null });
  });
});

describe("Confirmation and Admin queue for Exceptions", () => {
  const t = useSeam1();

  async function prepareCancellation() {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
    });
    const proposer = t.user({ displayName: "Abu Hasan" });
    const propose = await proposer.lecture.propose({
      placeId: place.id,
      title: "Kajian Lain",
      pattern: { kind: "weekly", days: ["saturday"] },
      timing: { kind: "fixed", time: "08:00" },
      speakers: [],
      notDuplicate: true,
    });
    if (propose.result !== "created") throw new Error("duplicate");
    await t.admin().admin.queue.decide({
      kind: "lecture",
      id: propose.lecture.id,
      decision: "approve",
      revision: 0,
    });
    const { exception } = await proposer.exception.record({
      lectureId: lecture.id,
      date: WEDNESDAY,
      kind: "cancelled",
    });
    return { place, lecture, exception, proposer };
  }

  const wednesdayOccurrence = async (placeId: string) =>
    (
      await t.anonymous().place.detail({ id: placeId, date: WEDNESDAY })
    ).lectures[0]?.occurrences.find((occurrence) => occurrence.date === WEDNESDAY);

  it("correct Confirmations make it Verified", async () => {
    const { place, exception } = await prepareCancellation();
    for (let i = 0; i < 3; i++) {
      await t.user().confirmation.give({ kind: "exception", id: exception.id, value: "correct" });
    }
    expect(await wednesdayOccurrence(place.id)).toMatchObject({
      cancelled: true,
      exceptions: [{ id: exception.id, status: "verified" }],
    });
  });

  it("a Rejected Exception stops affecting the Occurrence", async () => {
    const { place, exception } = await prepareCancellation();
    for (let i = 0; i < 3; i++) {
      await t.user().confirmation.give({ kind: "exception", id: exception.id, value: "incorrect" });
    }
    expect(await wednesdayOccurrence(place.id)).toMatchObject({
      cancelled: false,
      changed: false,
      exceptions: [],
    });
  });

  it("appears in the Admin queue with the Occurrence context, then can be approved", async () => {
    const { place, lecture, exception } = await prepareCancellation();
    const admin = t.admin();
    expect(await admin.admin.queue.summary()).toContainEqual({
      kind: "exception",
      label: "Perubahan",
      count: 1,
    });
    expect(await admin.admin.queue.list({ kind: "exception" })).toEqual([
      {
        id: exception.id,
        title: "Libur · Tafsir Juz 'Amma",
        subtitle: "Masjid Al Ikhlas",
        details: [
          { label: "Perubahan", value: "Libur" },
          { label: "Sesi", value: "Rabu, 16 Desember 2026 · 19:30 WIB" },
          { label: "Jadwal biasa", value: "Setiap Rabu · 19:30 WIB" },
        ],
        link: { label: "Lihat Kajian", href: `/kajian/${lecture.id}` },
        proposer: expect.objectContaining({ displayName: "Abu Hasan", verified: 1 }),
        confirmation: { correct: 0, incorrect: 0 },
        revision: 0,
        createdAt: expect.any(String),
      },
    ]);

    await admin.admin.queue.decide({
      kind: "exception",
      id: exception.id,
      decision: "approve",
    });
    expect(await admin.admin.queue.list({ kind: "exception" })).toEqual([]);
    expect(await wednesdayOccurrence(place.id)).toMatchObject({
      cancelled: true,
      exceptions: [{ status: "verified" }],
    });
    await expect(
      admin.admin.queue.decide({ kind: "exception", id: exception.id, decision: "reject" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rejected by an Admin: the Occurrence returns to normal", async () => {
    const { place, exception } = await prepareCancellation();
    await t.admin().admin.queue.decide({ kind: "exception", id: exception.id, decision: "reject" });
    expect(await wednesdayOccurrence(place.id)).toMatchObject({ cancelled: false, exceptions: [] });
  });

  it("speaker changes and time changes are detailed in the queue", async () => {
    const { lecture, proposer } = await prepareCancellation();
    const replacement = await seedSpeaker(t.db, {
      name: "Budi Santoso",
      honorific: "Ustadz",
      status: "verified",
    });
    t.clock.advance(60_000);
    await proposer.exception.record({
      lectureId: lecture.id,
      date: "2026-12-23",
      kind: "speaker_changed",
      speakers: [{ id: replacement.id }],
    });
    t.clock.advance(60_000);
    await proposer.exception.record({
      lectureId: lecture.id,
      date: "2026-12-30",
      kind: "time_changed",
      time: "20:00",
    });
    const list = await t.admin().admin.queue.list({ kind: "exception" });
    expect(list.map((i) => [i.title, i.details[0]])).toEqual([
      ["Libur · Tafsir Juz 'Amma", { label: "Perubahan", value: "Libur" }],
      [
        "Ganti Pemateri · Tafsir Juz 'Amma",
        { label: "Perubahan", value: "Ganti Pemateri: Ust. Budi Santoso" },
      ],
      ["Ganti jam · Tafsir Juz 'Amma", { label: "Perubahan", value: "Ganti jam: 20:00 WIB" }],
    ]);
  });
});

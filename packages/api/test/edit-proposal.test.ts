import { describe, expect, it } from "vitest";

import { importOsmPlaces } from "../src/osm/import.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB. Sample Lecture: every Wednesday 19:30.
const WEDNESDAY = "2026-12-16";
const THURSDAY = "2026-12-17";

describe("Lecture Edit Proposal", () => {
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

  const lectureAt = async (placeId: string, lectureId: string, date = WEDNESDAY) =>
    (await t.anonymous().place.detail({ id: placeId, date })).lectures.find(
      (lecture) => lecture.id === lectureId,
    );

  it("does not change data before it is Verified; the old data shows with a summary of the proposal", async () => {
    const { place, lecture } = await prepare();

    const result = await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "20:00" },
    });
    expect(result.result).toBe("created");

    const old = await lectureAt(place.id, lecture.id);
    expect(old?.pattern).toEqual({ kind: "weekly", days: ["wednesday"] });
    expect(old?.occurrences.map((occurrence) => [occurrence.date, occurrence.startTime])).toEqual([
      [WEDNESDAY, "19:30"],
    ]);

    const proposals = await t.anonymous().editProposal.list({ placeId: place.id });
    expect(proposals).toEqual([
      expect.objectContaining({
        id: result.editProposal.id,
        target: { kind: "lecture", id: lecture.id },
        discontinue: false,
        details: [
          {
            label: "Jadwal",
            old: "Setiap Rabu · 19:30 WIB",
            new: "Setiap Kamis · 20:00 WIB",
          },
        ],
      }),
    ]);
    expect(await t.anonymous().editProposal.list({ lectureId: lecture.id })).toHaveLength(1);
  });

  async function correctConfirmation(id: string, count = 3) {
    for (let i = 0; i < count; i++) {
      await t.user().confirmation.give({ kind: "edit_proposal", id, value: "correct" });
    }
  }

  it("applies the changes once Verified through Confirmations", async () => {
    const { place, lecture } = await prepare();
    const replacement = await seedSpeaker(t.db, { name: "Budi Santoso" });
    const { editProposal } = await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "20:00" },
      speakers: [{ id: replacement.id }],
      topic: "Kitab Riyadhus Shalihin",
      audience: "men",
    });

    await correctConfirmation(editProposal.id);

    const updated = await lectureAt(place.id, lecture.id);
    expect(updated).toMatchObject({
      pattern: { kind: "weekly", days: ["thursday"] },
      topic: "Kitab Riyadhus Shalihin",
      audience: "men",
      speakers: [expect.objectContaining({ id: replacement.id })],
    });
    expect(
      updated?.occurrences.map((occurrence) => [occurrence.date, occurrence.startTime]),
    ).toEqual([[THURSDAY, "20:00"]]);
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
  });

  it("applies the changes once an Admin approves", async () => {
    const { place, lecture } = await prepare();
    const { editProposal } = await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Tafsir Al-Mulk",
    });

    const admin = t.admin();
    const queue = await admin.admin.queue.list({ kind: "edit_proposal" });
    expect(queue).toEqual([
      expect.objectContaining({
        id: editProposal.id,
        title: "Edit Kajian · Tafsir Juz 'Amma",
        subtitle: "Masjid Al Ikhlas",
        details: [{ label: "Judul", value: "Tafsir Juz 'Amma → Tafsir Al-Mulk" }],
        link: { label: "Lihat Kajian", href: `/kajian/${lecture.id}` },
        confirmation: { correct: 0, incorrect: 0 },
      }),
    ]);
    await admin.admin.queue.decide({
      kind: "edit_proposal",
      id: editProposal.id,
      decision: "approve",
    });

    expect((await lectureAt(place.id, lecture.id))?.title).toBe("Tafsir Al-Mulk");
    expect(await admin.admin.queue.list({ kind: "edit_proposal" })).toEqual([]);
  });

  it("rejected by an Admin: data unchanged, proposal gone", async () => {
    const { place, lecture } = await prepare();
    const { editProposal } = await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Tafsir Al-Mulk",
    });
    await t
      .admin()
      .admin.queue.decide({ kind: "edit_proposal", id: editProposal.id, decision: "reject" });

    expect((await lectureAt(place.id, lecture.id))?.title).toBe("Tafsir Juz 'Amma");
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
  });

  async function prepareWithLive() {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      livestreamUrl: "https://youtube.com/@lama",
      notes: "Lantai 2",
    });
    return { place, lecture };
  }

  const lecturePage = async (id: string) => (await t.anonymous().share.lecture({ id })).lecture;
  const publicDetails = async (lectureId: string) =>
    (await t.anonymous().editProposal.list({ lectureId })).map((proposal) => proposal.details);
  const queueDetails = async () =>
    (await t.admin().admin.queue.list({ kind: "edit_proposal" })).map((item) => item.details);

  it.each([
    { kind: "weekly" as const, days: ["wednesday" as const] },
    { kind: "monthly" as const, day: "saturday" as const, weeksOfMonth: [1, 3] },
    { kind: "one_off" as const, date: THURSDAY },
  ])("an unchanged $kind schedule is not part of the proposal", async (pattern) => {
    const place = await seedPlace(t.db);
    const lecture = await seedLecture(t.db, { placeId: place.id, title: "Lama", pattern });
    await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Baru",
      pattern,
      timing: { kind: "fixed", time: "19:30" },
    });
    expect(await publicDetails(lecture.id)).toEqual([
      [{ label: "Judul", old: "Lama", new: "Baru" }],
    ]);
  });

  describe("live link and notes", () => {
    it("changing both shows the old and new values, and applies once Verified", async () => {
      const { lecture } = await prepareWithLive();
      const { editProposal } = await t.user().editProposal.proposeLecture({
        lectureId: lecture.id,
        livestreamUrl: " https://youtube.com/@baru ",
        notes: " Pindah ke lantai 1 ",
      });

      expect(await publicDetails(lecture.id)).toEqual([
        [
          {
            label: "Link live",
            old: "https://youtube.com/@lama",
            new: "https://youtube.com/@baru",
          },
          { label: "Catatan", old: "Lantai 2", new: "Pindah ke lantai 1" },
        ],
      ]);
      expect(await queueDetails()).toEqual([
        [
          { label: "Link live", value: "https://youtube.com/@lama → https://youtube.com/@baru" },
          { label: "Catatan", value: "Lantai 2 → Pindah ke lantai 1" },
        ],
      ]);
      expect(await lecturePage(lecture.id)).toMatchObject({
        livestreamUrl: "https://youtube.com/@lama",
        notes: "Lantai 2",
      });

      await correctConfirmation(editProposal.id);

      expect(await lecturePage(lecture.id)).toMatchObject({
        livestreamUrl: "https://youtube.com/@baru",
        notes: "Pindah ke lantai 1",
      });
    });

    it("an empty value clears the field, shown as such and applied once Verified", async () => {
      const { lecture } = await prepareWithLive();
      const { editProposal } = await t
        .user()
        .editProposal.proposeLecture({ lectureId: lecture.id, livestreamUrl: "", notes: " " });

      expect(await publicDetails(lecture.id)).toEqual([
        [
          { label: "Link live", old: "https://youtube.com/@lama", new: null },
          { label: "Catatan", old: "Lantai 2", new: null },
        ],
      ]);
      expect(await queueDetails()).toEqual([
        [
          { label: "Link live", value: "https://youtube.com/@lama → (kosong)" },
          { label: "Catatan", value: "Lantai 2 → (kosong)" },
        ],
      ]);

      await correctConfirmation(editProposal.id);

      expect(await lecturePage(lecture.id)).toMatchObject({ livestreamUrl: null, notes: null });
    });

    it("unchanged values are not part of the proposal", async () => {
      const { lecture } = await prepareWithLive();
      const unchanged = {
        lectureId: lecture.id,
        livestreamUrl: "https://youtube.com/@lama",
        notes: "Lantai 2",
      };
      await expect(t.user().editProposal.proposeLecture(unchanged)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Tidak ada yang berubah dari data sekarang",
      });

      const { editProposal } = await t
        .user()
        .editProposal.proposeLecture({ ...unchanged, title: "Tafsir Al-Mulk" });
      expect(await publicDetails(lecture.id)).toEqual([
        [{ label: "Judul", old: "Tafsir Juz 'Amma", new: "Tafsir Al-Mulk" }],
      ]);

      await correctConfirmation(editProposal.id);

      expect(await lecturePage(lecture.id)).toMatchObject({
        title: "Tafsir Al-Mulk",
        livestreamUrl: "https://youtube.com/@lama",
        notes: "Lantai 2",
      });
    });

    it.each([
      [
        { kind: "weekly" as const, days: ["tuesday" as const, "thursday" as const] },
        { kind: "weekly" as const, days: ["thursday" as const, "tuesday" as const] },
      ],
      [
        { kind: "monthly" as const, day: "sunday" as const, weeksOfMonth: [1, 3] },
        { kind: "monthly" as const, day: "sunday" as const, weeksOfMonth: [3, 1] },
      ],
    ])("another order of days or weeks is not a change (%#)", async (pattern, reordered) => {
      const place = await seedPlace(t.db);
      const lecture = await seedLecture(t.db, { placeId: place.id, pattern });

      await expect(
        t.user().editProposal.proposeLecture({ lectureId: lecture.id, pattern: reordered }),
      ).rejects.toMatchObject({ message: "Tidak ada yang berubah dari data sekarang" });
    });

    it("clearing fields that are already empty is not a change", async () => {
      const { lecture } = await prepare();
      await expect(
        t
          .user()
          .editProposal.proposeLecture({ lectureId: lecture.id, livestreamUrl: "", notes: "" }),
      ).rejects.toMatchObject({ message: "Tidak ada yang berubah dari data sekarang" });
    });

    it.each([
      ["changed", { livestreamUrl: "https://youtube.com/@baru", notes: "Lantai 1" }],
      ["cleared", { livestreamUrl: "", notes: "" }],
    ])("the same %s values from another account are not stored twice", async (_, values) => {
      const { lecture } = await prepareWithLive();
      const first = await t
        .user()
        .editProposal.proposeLecture({ lectureId: lecture.id, ...values });
      const second = await t
        .user()
        .editProposal.proposeLecture({ lectureId: lecture.id, ...values });
      expect(second).toEqual({ result: "already_exists", editProposal: first.editProposal });
    });

    it.each([
      ["not a URL", { livestreamUrl: "youtube" }, "Link live harus berupa URL"],
      ["not http(s)", { livestreamUrl: "javascript:alert(1)" }, "Link live harus berupa URL"],
      ["notes too long", { notes: "a".repeat(501) }, "Catatan terlalu panjang"],
    ])("rejects invalid values: %s", async (_, values, message) => {
      const { lecture } = await prepareWithLive();
      await expect(
        t.user().editProposal.proposeLecture({ lectureId: lecture.id, ...values }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST", message });
    });
  });

  describe("no longer held (Discontinued)", () => {
    it("once Verified, the Lecture is Discontinued and disappears from the map", async () => {
      const { place, lecture } = await prepare();
      const { editProposal } = await t
        .user()
        .editProposal.proposeLecture({ lectureId: lecture.id, discontinue: true });

      const proposals = await t.anonymous().editProposal.list({ lectureId: lecture.id });
      expect(proposals).toEqual([expect.objectContaining({ discontinue: true, details: [] })]);
      expect(await lectureAt(place.id, lecture.id)).toBeDefined();

      await correctConfirmation(editProposal.id);

      expect(await lectureAt(place.id, lecture.id)).toBeUndefined();
      const map = await t.anonymous().map.places({
        bounds: { west: 106.8, south: -6.2, east: 106.9, north: -6.1 },
        zoom: 16,
      });
      expect(map.places).toEqual([expect.objectContaining({ id: place.id, hasLecture: false })]);
    });

    it("cannot be combined with other changes", async () => {
      const { lecture } = await prepare();
      await expect(
        t
          .user()
          .editProposal.proposeLecture({ lectureId: lecture.id, discontinue: true, title: "X" }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Usulan berhenti tidak bisa digabung dengan perubahan lain",
      });
    });

    it("no automatic expiry: an old Lecture without Confirmations is still shown", async () => {
      const { place, lecture } = await prepare();
      t.clock.advance(400 * 24 * 60 * 60_000);
      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(detail.lectures.map((listed) => listed.id)).toEqual([lecture.id]);
    });
  });
});

/** One mosque from an OSM import (sample data). */
const feature = (tags: Record<string, string>, location = { lng: 106.8013, lat: -6.2355 }) => ({
  type: "node" as const,
  id: 101,
  location,
  tags: { amenity: "place_of_worship", religion: "muslim", ...tags },
});

describe("Place Edit Proposal", () => {
  const t = useSeam1();

  const runImport = (f: ReturnType<typeof feature>) =>
    importOsmPlaces(t.db, [f], { now: t.clock.now(), source: "sample" });

  async function approve(id: string) {
    await t.admin().admin.queue.decide({ kind: "edit_proposal", id, decision: "approve" });
  }

  it("a Verified correction to an OSM Place is not overwritten by a re-import", async () => {
    await runImport(feature({ name: "Masjid Al Azhr", "addr:street": "Jl. Sisingamangaraja" }));
    const start = await t.anonymous().place.fromOsm({ type: "node", id: 101 });

    const { editProposal } = await t.user().editProposal.proposePlace({
      placeId: start.id,
      name: "Masjid Agung Al-Azhar",
      location: { lng: 106.8015, lat: -6.2358 },
    });
    // Before it is Verified, the old data is still shown.
    expect((await t.anonymous().place.detail({ id: start.id })).name).toBe("Masjid Al Azhr");
    expect(await t.anonymous().editProposal.list({ placeId: start.id })).toEqual([
      expect.objectContaining({
        target: { kind: "place", id: start.id },
        details: [
          { label: "Nama", old: "Masjid Al Azhr", new: "Masjid Agung Al-Azhar" },
          expect.objectContaining({ label: "Posisi", old: "-6.235500, 106.801300" }),
        ],
      }),
    ]);
    await approve(editProposal.id);

    t.clock.advance(30 * 24 * 60 * 60_000);
    await runImport(
      feature({ name: "Masjid Al Azhr", "addr:street": "Jl. Sisingamangaraja No. 1" }),
    );

    expect(await t.anonymous().place.detail({ id: start.id })).toMatchObject({
      name: "Masjid Agung Al-Azhar",
      location: { lng: 106.8015, lat: -6.2358 },
      timeZone: "WIB",
      // Uncorrected columns keep following OSM.
      address: "Jl. Sisingamangaraja No. 1",
    });
  });

  it("facilities can be proposed and show in the Place detail once Verified", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const { editProposal } = await t.user().editProposal.proposePlace({
      placeId: place.id,
      facilities: ["ablution_area", "motorcycle_parking", "womens_area"],
    });
    expect((await t.anonymous().place.detail({ id: place.id })).facilities).toEqual([]);
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([
      expect.objectContaining({
        details: [
          { label: "Fasilitas", old: null, new: "Area akhwat, Parkir motor, Tempat wudhu" },
        ],
      }),
    ]);

    await approve(editProposal.id);

    expect((await t.anonymous().place.detail({ id: place.id })).facilities.toSorted()).toEqual([
      "ablution_area",
      "motorcycle_parking",
      "womens_area",
    ]);
  });

  it("rejects a position outside Indonesia and a proposal with no changes", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const user = t.user();
    await expect(
      user.editProposal.proposePlace({ placeId: place.id, location: { lat: 1.29, lng: 103.85 } }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Titik ini di luar wilayah Indonesia",
    });
    await expect(
      user.editProposal.proposePlace({ placeId: place.id, name: "Masjid Al Ikhlas" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Tidak ada yang berubah dari data sekarang",
    });
  });
});

describe("Edit Proposal: Proposal rules", () => {
  const t = useSeam1();

  async function verifiedLecture() {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const lecture = await seedLecture(t.db, { placeId: place.id, title: "Tafsir Juz 'Amma" });
    return { place, lecture };
  }

  it("uses the daily Proposal limit", async () => {
    const { lecture } = await verifiedLecture();
    const newAccount = t.user({ createdAt: t.clock.now() });
    for (let i = 1; i <= 5; i++) {
      await newAccount.editProposal.proposeLecture({ lectureId: lecture.id, title: `Judul ${i}` });
    }
    expect(await newAccount.proposal.quota()).toMatchObject({ used: 5, remaining: 0 });
    await expect(
      newAccount.editProposal.proposeLecture({ lectureId: lecture.id, title: "Judul 6" }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("only for Lectures that are already Verified", async () => {
    const place = await seedPlace(t.db);
    const lecture = await seedLecture(t.db, { placeId: place.id, status: "proposed" });
    await expect(
      t.user().editProposal.proposeLecture({ lectureId: lecture.id, title: "Lain" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("the same proposal from another account is not stored twice", async () => {
    const { lecture } = await verifiedLecture();
    const fields = { lectureId: lecture.id, timing: { kind: "fixed" as const, time: "20:00" } };
    const first = await t.user().editProposal.proposeLecture(fields);
    const second = await t.user().editProposal.proposeLecture(fields);
    expect(second).toEqual({ result: "already_exists", editProposal: first.editProposal });
  });

  it("the proposer cannot confirm their own Edit Proposal", async () => {
    const { lecture } = await verifiedLecture();
    const proposer = t.user();
    const { editProposal } = await proposer.editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Lain",
    });
    await expect(
      proposer.confirmation.give({ kind: "edit_proposal", id: editProposal.id, value: "correct" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("Rejected through Confirmations: data unchanged and counted towards On Hold", async () => {
    const { place, lecture } = await verifiedLecture();
    const proposer = t.user();
    const ids: string[] = [];
    for (const title of ["Spam 1", "Spam 2", "Spam 3"]) {
      const { editProposal } = await proposer.editProposal.proposeLecture({
        lectureId: lecture.id,
        title,
      });
      ids.push(editProposal.id);
      for (let i = 0; i < 3; i++) {
        await t
          .user()
          .confirmation.give({ kind: "edit_proposal", id: editProposal.id, value: "incorrect" });
      }
    }
    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures.map((listed) => listed.title)).toEqual(["Tafsir Juz 'Amma"]);

    // On Hold: later Edit Proposals are shown neither publicly nor in the Admin queue.
    await proposer.editProposal.proposeLecture({ lectureId: lecture.id, title: "Spam 4" });
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
    expect(await t.admin().admin.queue.list({ kind: "edit_proposal" })).toEqual([]);
    expect(
      (await t.admin().admin.onHold.list()).map((account) => account.proposal.rejected),
    ).toEqual([3]);
  });

  it("an Admin can mark it Discontinued directly; its Edit Proposals go too", async () => {
    const { place, lecture } = await verifiedLecture();
    await t.user().editProposal.proposeLecture({ lectureId: lecture.id, title: "Lain" });
    const admin = t.admin();
    await admin.admin.lecture.discontinue({ id: lecture.id });
    expect((await t.anonymous().place.detail({ id: place.id })).lectures).toEqual([]);
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
    expect(await admin.admin.queue.list({ kind: "edit_proposal" })).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";

import { runScheduler } from "../src/notification/scheduler.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedPlace, seedSpeaker } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.
const WEDNESDAY = "2026-12-16";

const newSpeaker = (name: string) => ({ new: { name, honorific: "Ustadz" } });

/** The `i`-th One-off Lecture, each on a different date so none counts as a duplicate. */
function nthLecture(placeId: string, i: number, speakers: ReturnType<typeof newSpeaker>[] = []) {
  return {
    placeId,
    title: `Kajian ${i}`,
    pattern: {
      kind: "one_off" as const,
      date: new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
    },
    timing: { kind: "fixed" as const, time: "19:30" },
    speakers,
  };
}

const device = (name: string) => ({
  endpoint: `https://push.test/${name}`,
  keys: { p256dh: `p256dh-${name}`, auth: `auth-${name}` },
});

describe("Admin entries", () => {
  const t = useSeam1();
  const tick = () => runScheduler(t.context(null));
  /** Pushes sent so far, as device name + title + body. */
  const sent = () =>
    t.pushSender.sent.map(({ target, message }) => ({
      to: target.endpoint.replace("https://push.test/", ""),
      title: message.title,
      body: message.body,
    }));

  /** `/admin` queue tabs with a Proposal that waits for a decision. */
  const waitingInQueue = async () =>
    (await t.admin().admin.queue.summary()).filter((tab) => tab.count > 0);

  /** Tafsir Juz 'Amma, Verified, every Wednesday 19:30 WIB with Ust. Ahmad Fauzan. */
  async function wednesdayLecture() {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const speaker = await seedSpeaker(t.db, { name: "Ahmad Fauzan", status: "verified" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
      speakers: [speaker.id],
    });
    return { place, speaker, lecture };
  }

  /** An Admin and a User, both with push on and following this Speaker. */
  async function followers(speakerId: string) {
    const admin = t.admin();
    const community = t.user();
    await admin.notification.subscribe(device("admin"));
    await community.notification.subscribe(device("community"));
    await admin.follow.add({ kind: "speaker", id: speakerId });
    await community.follow.add({ kind: "speaker", id: speakerId });
    return { admin, community };
  }

  describe("daily Proposal limit", () => {
    it("an Admin has none, also for new Speakers and on a new account", async () => {
      const place = await seedPlace(t.db);
      const admin = t.admin({ createdAt: t.clock.now() });
      for (let i = 0; i < 22; i++) {
        const result = await admin.lecture.propose(nthLecture(place.id, i, [newSpeaker(`U${i}`)]));
        expect(result.result).toBe("created");
      }
      expect(await admin.proposal.quota()).toEqual({
        limit: null,
        used: 44,
        remaining: null,
        newAccount: false,
      });
    });

    it("the Community Photo limit stays the same for an Admin", async () => {
      expect(await t.admin().photo.quota()).toEqual({ limit: 5, used: 0, remaining: 5 });
    });
  });

  describe("are Verified right away", () => {
    it("a Lecture, with its new and its existing Proposed Speakers", async () => {
      const place = await seedPlace(t.db);
      const existing = await seedSpeaker(t.db, { name: "Budi Santoso", status: "proposed" });
      const admin = t.admin();

      const input = nthLecture(place.id, 0, [newSpeaker("Ahmad Fauzan")]);
      const result = await admin.lecture.propose({
        ...input,
        speakers: [...input.speakers, { id: existing.id }],
      });
      if (result.result !== "created") throw new Error("duplicate");

      const { lecture } = await t.anonymous().share.lecture({ id: result.lecture.id });
      expect(lecture.status).toBe("verified");
      expect(lecture.speakers).toEqual([
        expect.objectContaining({ name: "Ahmad Fauzan", status: "verified" }),
        expect.objectContaining({ name: "Budi Santoso", status: "verified" }),
      ]);
      expect(await waitingInQueue()).toEqual([]);
    });

    it("a Place", async () => {
      const result = await t.admin().place.propose({
        kind: "building",
        name: "Aula RW 05",
        location: { lng: 106.8, lat: -6.2 },
      });
      if (result.result !== "created") throw new Error("duplicate");

      const place = await t.anonymous().place.detail({ id: result.place.id });
      expect(place.status).toBe("verified");
      expect(await waitingInQueue()).toEqual([]);
    });

    it("an Exception, without an earlier Verified Proposal", async () => {
      const { place, lecture } = await wednesdayLecture();
      const admin = t.admin();
      expect(await admin.exception.mayRecord()).toEqual({ allowed: true, reason: null });
      await admin.exception.record({
        lectureId: lecture.id,
        date: WEDNESDAY,
        kind: "speaker_changed",
        speakers: [newSpeaker("Budi Santoso")],
      });

      const { lectures } = await t.anonymous().place.detail({ id: place.id });
      expect(lectures[0]!.occurrences[0]).toMatchObject({
        exceptions: [{ kind: "speaker_changed", status: "verified" }],
        speakers: [{ name: "Budi Santoso", status: "verified" }],
      });
      expect(await waitingInQueue()).toEqual([]);
    });

    it("a Lecture Edit Proposal, which is applied", async () => {
      const { lecture } = await wednesdayLecture();
      const result = await t.admin().editProposal.proposeLecture({
        lectureId: lecture.id,
        title: "Tafsir Al-Mulk",
        speakers: [newSpeaker("Budi Santoso")],
      });
      expect(result.result).toBe("created");

      const now = (await t.anonymous().share.lecture({ id: lecture.id })).lecture;
      expect(now).toMatchObject({
        title: "Tafsir Al-Mulk",
        speakers: [{ name: "Budi Santoso", status: "verified" }],
      });
      expect(await t.anonymous().editProposal.list({ lectureId: lecture.id })).toEqual([]);
      expect(await waitingInQueue()).toEqual([]);
    });

    it("an Edit Proposal that the Lecture is no longer held: Discontinued", async () => {
      const { place, lecture } = await wednesdayLecture();
      await t.admin().editProposal.proposeLecture({ lectureId: lecture.id, discontinue: true });
      expect((await t.anonymous().place.detail({ id: place.id })).lectures).toEqual([]);
    });

    it("a Place Edit Proposal, which is applied", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Lama" });
      await t.admin().editProposal.proposePlace({ placeId: place.id, name: "Masjid Baru" });
      expect((await t.anonymous().place.detail({ id: place.id })).name).toBe("Masjid Baru");
      expect(await waitingInQueue()).toEqual([]);
    });
  });

  describe("notifications", () => {
    it("a new Lecture reaches followers once; the Admin gets nothing", async () => {
      const { place, speaker } = await wednesdayLecture();
      const { admin } = await followers(speaker.id);
      await admin.lecture.propose({ ...nthLecture(place.id, 0), speakers: [{ id: speaker.id }] });
      await tick();
      await tick();
      expect(sent()).toEqual([
        {
          to: "community",
          title: "Kajian baru: Ust. Ahmad Fauzan",
          body: "Kajian 0 · Jumat, 1 Januari 2027 · 19:30 WIB · Masjid Al Ikhlas",
        },
      ]);
    });

    it("an Exception reaches followers once, as verified news; the Admin gets nothing", async () => {
      const { speaker, lecture } = await wednesdayLecture();
      const { admin } = await followers(speaker.id);
      await admin.exception.record({ lectureId: lecture.id, date: WEDNESDAY, kind: "cancelled" });
      await tick();
      await tick();
      expect(sent()).toEqual([
        {
          to: "community",
          title: "Libur: Tafsir Juz 'Amma",
          body: "Sesi Rabu, 16 Desember 2026 (19:30 WIB) di Masjid Al Ikhlas libur.",
        },
      ]);
    });

    it("the Admin gets none for their own Place and Edit Proposals either", async () => {
      const { place, lecture } = await wednesdayLecture();
      const admin = t.admin();
      await admin.notification.subscribe(device("admin"));
      await admin.place.propose({
        kind: "building",
        name: "Aula RW 05",
        location: { lng: 107.6, lat: -6.9 },
      });
      await admin.editProposal.proposePlace({ placeId: place.id, name: "Masjid Baru" });
      await admin.editProposal.proposeLecture({ lectureId: lecture.id, title: "Tafsir Al-Mulk" });
      await tick();
      expect(sent()).toEqual([]);
    });

    it("a User whose Proposal an Admin approves is still told", async () => {
      const { place } = await wednesdayLecture();
      const user = t.user();
      await user.notification.subscribe(device("user"));
      const result = await user.lecture.propose(nthLecture(place.id, 0));
      if (result.result !== "created") throw new Error("duplicate");
      await t.admin().admin.queue.decide({
        kind: "lecture",
        id: result.lecture.id,
        decision: "approve",
        revision: 0,
      });
      await tick();
      expect(sent()).toMatchObject([{ to: "user", title: "Usulanmu Terverifikasi" }]);
    });
  });

  describe("duplicate checks still apply", () => {
    it("a similar Lecture or Place is offered instead of saved", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const existing = await t.user().lecture.propose(nthLecture(place.id, 0));
      if (existing.result !== "created") throw new Error("duplicate");

      const admin = t.admin();
      expect(await admin.lecture.propose(nthLecture(place.id, 0))).toMatchObject({
        result: "duplicate",
        duplicates: [{ id: existing.lecture.id, status: "proposed" }],
      });
      expect(
        await admin.place.propose({
          kind: "mosque",
          name: "Masjid Al Ikhlas",
          location: { lng: place.location.x, lat: place.location.y },
        }),
      ).toMatchObject({ result: "duplicate", duplicates: [{ id: place.id }] });
    });

    it("the same Exception or Edit Proposal is not saved twice, nor Verified by the attempt", async () => {
      const { place, lecture } = await wednesdayLecture();
      const user = t.user();
      const own = await user.lecture.propose(nthLecture(place.id, 0));
      if (own.result !== "created") throw new Error("duplicate");
      const admin = t.admin();
      await admin.admin.queue.decide({
        kind: "lecture",
        id: own.lecture.id,
        decision: "approve",
        revision: 0,
      });
      const cancelled = { lectureId: lecture.id, date: WEDNESDAY, kind: "cancelled" as const };
      const edit = { lectureId: lecture.id, title: "Tafsir Al-Mulk" };
      const { exception } = await user.exception.record(cancelled);
      const { editProposal } = await user.editProposal.proposeLecture(edit);

      expect(await admin.exception.record(cancelled)).toEqual({
        result: "already_exists",
        exception,
      });
      expect(await admin.editProposal.proposeLecture(edit)).toEqual({
        result: "already_exists",
        editProposal,
      });
      expect(
        await admin.confirmation.view({ kind: "exception", ids: [exception.id] }),
      ).toMatchObject([{ status: "proposed" }]);
      expect((await t.anonymous().share.lecture({ id: lecture.id })).lecture.title).toBe(
        "Tafsir Juz 'Amma",
      );
    });
  });

  it("a User's entry with a new Speaker stays Proposed and waits in the queue", async () => {
    const place = await seedPlace(t.db);
    const result = await t
      .user()
      .lecture.propose(nthLecture(place.id, 0, [newSpeaker("Ahmad Fauzan")]));
    if (result.result !== "created") throw new Error("duplicate");
    expect((await t.anonymous().share.lecture({ id: result.lecture.id })).lecture).toMatchObject({
      status: "proposed",
      speakers: [{ status: "proposed" }],
    });
    expect(await t.admin().admin.queue.summary()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "lecture", count: 1 }),
        expect.objectContaining({ kind: "speaker", count: 1 }),
      ]),
    );
  });
});

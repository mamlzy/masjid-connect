import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import { runScheduler } from "../src/notifications/scheduler.ts";
import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";

type Client = RouterClient<AppRouter>;

// Default test clock: Tuesday 2026-12-15 19:00 WIB.
const WEDNESDAY = "2026-12-16";

const devices = (name: string) => ({
  endpoint: `https://push.test/${name}`,
  keys: { p256dh: `p256dh-${name}`, auth: `auth-${name}` },
});

async function proposeLecture(client: Client, placeId: string, title = "Tafsir Juz 'Amma") {
  const result = await client.lecture.propose({
    placeId,
    title,
    pattern: { kind: "weekly", days: ["saturday"] },
    timing: { kind: "fixed", time: "08:00" },
    speakers: [],
    notDuplicate: true,
  });
  if (result.result !== "created") throw new Error("duplicate");
  return result.lecture.id;
}

describe("push notifications", () => {
  const t = useSeam1();
  /** One scheduler round (the API runs it every minute). */
  const tick = () => runScheduler(t.context(null));
  const submitted = () => t.pushSender.sent.map((s) => ({ to: s.target.endpoint, ...s.message }));

  describe("Your Proposal is Verified", () => {
    it("is sent to every device of the proposer, after commit, only once", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      await proposer.notification.subscription(devices("phone"));
      await proposer.notification.subscription(devices("laptop"));
      const lectureId = await proposeLecture(proposer, place.id);

      await t.admin().admin.queue.decide({ kind: "lecture", id: lectureId, decision: "approve" });
      expect(submitted()).toEqual([]);

      await tick();
      await tick();
      const message = {
        title: "Usulanmu Terverifikasi",
        body: "Kajian “Tafsir Juz 'Amma” kini Terverifikasi. Terima kasih atas kontribusimu!",
        url: `/kajian/${lectureId}`,
      };
      expect(submitted()).toEqual([
        expect.objectContaining({ to: "https://push.test/phone", ...message }),
        expect.objectContaining({ to: "https://push.test/laptop", ...message }),
      ]);
      expect(t.pushSender.sent[0]!.target.keys).toEqual({
        p256dh: "p256dh-phone",
        auth: "auth-phone",
      });
    });

    it("also for a Place Verified through community Confirmations", async () => {
      const proposer = t.user();
      await proposer.notification.subscription(devices("phone"));
      const result = await proposer.place.propose({
        kind: "building",
        name: "Aula RW 05",
        location: { lng: 106.8, lat: -6.2 },
      });
      if (result.result !== "created") throw new Error("duplicate");
      for (let i = 0; i < 3; i++) {
        await t.user().confirmation.give({ kind: "place", id: result.place.id, value: "correct" });
      }
      await tick();
      expect(submitted()).toEqual([
        expect.objectContaining({
          title: "Usulanmu Terverifikasi",
          body: "Tempat “Aula RW 05” kini Terverifikasi. Terima kasih atas kontribusimu!",
          url: `/tempat/${result.place.id}`,
        }),
      ]);
    });

    it("also for a Verified Edit Proposal", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const lecture = await seedLecture(t.db, { placeId: place.id, title: "Tafsir Juz 'Amma" });
      const proposer = t.user();
      await proposer.notification.subscription(devices("phone"));
      const { editProposal } = await proposer.editProposal.proposeLecture({
        lectureId: lecture.id,
        title: "Tafsir Al-Mulk",
      });
      await t
        .admin()
        .admin.queue.decide({ kind: "edit_proposal", id: editProposal.id, decision: "approve" });

      await tick();
      expect(submitted()).toEqual([
        expect.objectContaining({
          title: "Usulanmu Terverifikasi",
          body: "Usulan Edit Kajian “Tafsir Al-Mulk” kini Terverifikasi. Terima kasih atas kontribusimu!",
          url: `/kajian/${lecture.id}`,
        }),
      ]);
    });
  });

  /** A proposer whose Lecture an Admin approves: triggers one "Usulanmu Terverifikasi". */
  async function approveProposalFrom(client: Client) {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const lectureId = await proposeLecture(client, place.id);
    await t.admin().admin.queue.decide({ kind: "lecture", id: lectureId, decision: "approve" });
  }

  describe("push subscriptions", () => {
    it("are stored per device and can be stopped", async () => {
      const me = t.user();
      expect(await me.notification.status({ endpoint: devices("phone").endpoint })).toEqual({
        publicKey: "test-public-key",
        thisDevice: false,
        preferences: { exception: true, reminder: true, verified: true, new_lecture: true },
      });
      await me.notification.subscription(devices("phone"));
      await me.notification.subscription(devices("phone"));
      await me.notification.subscription(devices("laptop"));
      expect(await me.notification.status({ endpoint: devices("phone").endpoint })).toMatchObject({
        thisDevice: true,
      });

      const status = await me.notification.discontinue({ endpoint: devices("laptop").endpoint });
      expect(status.thisDevice).toBe(false);
      await approveProposalFrom(me);
      await tick();
      expect(submitted().map((p) => p.to)).toEqual(["https://push.test/phone"]);
    });

    it("a device used by another account moves to the account that subscribed last", async () => {
      const ani = t.user();
      const budi = t.user();
      await ani.notification.subscription(devices("phone"));
      await budi.notification.subscription(devices("phone"));
      expect(
        (await ani.notification.status({ endpoint: devices("phone").endpoint })).thisDevice,
      ).toBe(false);

      await approveProposalFrom(ani);
      await tick();
      expect(submitted()).toEqual([]);
    });

    it("subscriptions rejected by the push service are deleted", async () => {
      const me = t.user();
      await me.notification.subscription(devices("phone"));
      await me.notification.subscription(devices("old"));
      t.pushSender.expiredEndpoints.add(devices("old").endpoint);

      await approveProposalFrom(me);
      await tick();
      expect(submitted().map((p) => p.to)).toEqual(["https://push.test/phone"]);
      expect((await me.notification.status({ endpoint: devices("old").endpoint })).thisDevice).toBe(
        false,
      );
    });

    it("only for signed-in Users", async () => {
      await expect(t.anonymous().notification.subscription(devices("phone"))).rejects.toMatchObject(
        {
          code: "UNAUTHORIZED",
        },
      );
    });
  });

  describe("preferences per kind", () => {
    it("kinds turned off are not sent, including those already queued", async () => {
      const me = t.user();
      await me.notification.subscription(devices("phone"));
      const status = await me.notification.updatePreferences({ kind: "verified", on: false });
      expect(status.preferences).toEqual({
        exception: true,
        reminder: true,
        verified: false,
        new_lecture: true,
      });
      await approveProposalFrom(me);
      await tick();
      expect(submitted()).toEqual([]);

      // Turned back on, then off while the notification is already queued.
      await me.notification.updatePreferences({ kind: "verified", on: true });
      await me.notification.updatePreferences({ kind: "verified", on: true });
      const place = await seedPlace(t.db, { name: "Masjid Kedua" });
      const lectureId = await proposeLecture(me, place.id, "Fiqih Shalat");
      await t.admin().admin.queue.decide({ kind: "lecture", id: lectureId, decision: "approve" });
      await me.notification.updatePreferences({ kind: "verified", on: false });
      await tick();
      expect(submitted()).toEqual([]);

      await me.notification.updatePreferences({ kind: "verified", on: true });
      const again = await me.notification.status({});
      expect(again.preferences.verified).toBe(true);
    });
  });

  /** A User with one active push subscription, following the given Speakers/Places. */
  async function follower(follow: { kind: "speaker" | "place"; id: string }[], name: string) {
    const client = t.user({ displayName: name });
    await client.notification.subscription(devices(name));
    for (const target of follow) await client.follow.add(target);
    return client;
  }

  /** A User allowed to record Exceptions (one of their Proposals is approved). */
  async function trustedUser(placeId: string): Promise<Client> {
    const client = t.user();
    const lectureId = await proposeLecture(client, placeId, "Kajian Lain");
    await t.admin().admin.queue.decide({ kind: "lecture", id: lectureId, decision: "approve" });
    return client;
  }

  /** Tafsir Juz 'Amma, every Wednesday 19:30 WIB at Masjid Al Ikhlas with Ust. Ahmad Fauzan. */
  async function wednesdayLecture() {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const ustadz = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
      speakers: [ustadz.id],
    });
    return { place, ustadz, lecture };
  }

  describe("Exceptions", () => {
    it("are announced to followers of the Place, the regular Speaker and the substitute Speaker", async () => {
      const { place, ustadz, lecture } = await wednesdayLecture();
      const replacement = await seedSpeaker(t.db, { name: "Budi Santoso", honorific: "Ustadz" });
      await follower([{ kind: "place", id: place.id }], "follows-place");
      await follower([{ kind: "speaker", id: ustadz.id }], "follows-speaker");
      await follower([{ kind: "speaker", id: replacement.id }], "follows-fill-in");
      await follower([], "not-following");
      const recorder = await trustedUser(place.id);
      await recorder.notification.subscription(devices("recorder"));
      await recorder.follow.add({ kind: "place", id: place.id });
      await tick();
      t.pushSender.sent.length = 0;

      await recorder.exception.record({
        lectureId: lecture.id,
        date: WEDNESDAY,
        kind: "speaker_changed",
        speakers: [{ id: replacement.id }],
      });
      expect(submitted()).toEqual([]);
      await tick();

      const message = {
        title: "Ganti Pemateri: Tafsir Juz 'Amma",
        body:
          "Sesi Rabu, 16 Desember 2026 (19:30 WIB) di Masjid Al Ikhlas diisi Ust. Budi Santoso. " +
          "Info jamaah, belum terverifikasi.",
        url: `/kajian/${lecture.id}`,
      };
      expect(submitted().toSorted((a, b) => a.to.localeCompare(b.to))).toEqual([
        expect.objectContaining({ to: "https://push.test/follows-fill-in", ...message }),
        expect.objectContaining({ to: "https://push.test/follows-place", ...message }),
        expect.objectContaining({ to: "https://push.test/follows-speaker", ...message }),
      ]);
    });

    it("content for cancellations and time changes; not announced again once Verified", async () => {
      const { place, lecture } = await wednesdayLecture();
      await follower([{ kind: "place", id: place.id }], "community");
      const recorder = await trustedUser(place.id);

      await recorder.exception.record({
        lectureId: lecture.id,
        date: WEDNESDAY,
        kind: "cancelled",
      });
      const { exception } = await recorder.exception.record({
        lectureId: lecture.id,
        date: "2026-12-23",
        kind: "time_changed",
        time: "20:00",
      });
      await tick();
      expect(submitted().map(({ title, body }) => ({ title, body }))).toEqual([
        {
          title: "Libur: Tafsir Juz 'Amma",
          body:
            "Sesi Rabu, 16 Desember 2026 (19:30 WIB) di Masjid Al Ikhlas libur. " +
            "Info jamaah, belum terverifikasi.",
        },
        {
          title: "Ganti jam: Tafsir Juz 'Amma",
          body:
            "Sesi Rabu, 23 Desember 2026 di Masjid Al Ikhlas pindah ke 20:00 WIB (semula 19:30 WIB). " +
            "Info jamaah, belum terverifikasi.",
        },
      ]);

      for (let i = 0; i < 3; i++) {
        await t.user().confirmation.give({ kind: "exception", id: exception.id, value: "correct" });
      }
      await tick();
      expect(submitted().filter((p) => p.to === "https://push.test/community")).toHaveLength(2);
    });

    it("an Exception Verified before it was announced mentions its status", async () => {
      const { place, lecture } = await wednesdayLecture();
      const recorder = await trustedUser(place.id);
      const { exception } = await recorder.exception.record({
        lectureId: lecture.id,
        date: WEDNESDAY,
        kind: "cancelled",
      });
      // Subscribes only after the Exception is recorded.
      await follower([{ kind: "place", id: place.id }], "community");
      await t
        .admin()
        .admin.queue.decide({ kind: "exception", id: exception.id, decision: "approve" });
      await tick();
      expect(submitted()).toEqual([
        expect.objectContaining({
          to: "https://push.test/community",
          body: "Sesi Rabu, 16 Desember 2026 (19:30 WIB) di Masjid Al Ikhlas libur.",
        }),
      ]);
    });
  });

  describe("new Lecture", () => {
    it("is announced when the Lecture is Verified, to its Speakers' followers only, not to its proposer", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const ustadz = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
      await follower([{ kind: "speaker", id: ustadz.id }], "follows-speaker");
      await follower([{ kind: "place", id: place.id }], "follows-place");
      const proposer = await follower([{ kind: "speaker", id: ustadz.id }], "proposer");

      const result = await proposer.lecture.propose({
        placeId: place.id,
        title: "Fiqih Muamalah",
        pattern: { kind: "weekly", days: ["saturday"] },
        timing: { kind: "fixed", time: "08:00" },
        speakers: [{ id: ustadz.id }],
        notDuplicate: true,
      });
      if (result.result !== "created") throw new Error("duplicate");
      // Still Proposed: not announced yet, so careless Proposals do not reach followers.
      await tick();
      expect(submitted()).toEqual([]);

      await t
        .admin()
        .admin.queue.decide({ kind: "lecture", id: result.lecture.id, decision: "approve" });
      await tick();

      expect(submitted().filter((p) => p.title.startsWith("Kajian baru"))).toEqual([
        expect.objectContaining({
          to: "https://push.test/follows-speaker",
          title: "Kajian baru: Ust. Ahmad Fauzan",
          body: "Fiqih Muamalah · Setiap Sabtu · 08:00 WIB · Masjid Al Ikhlas",
          url: `/kajian/${result.lecture.id}`,
        }),
      ]);
    });

    it("a Rejected Lecture is never announced", async () => {
      const place = await seedPlace(t.db);
      const ustadz = await seedSpeaker(t.db);
      await follower([{ kind: "speaker", id: ustadz.id }], "follows-speaker");
      const result = await t.user().lecture.propose({
        placeId: place.id,
        title: "Fiqih Muamalah",
        pattern: { kind: "weekly", days: ["saturday"] },
        timing: { kind: "fixed", time: "08:00" },
        speakers: [{ id: ustadz.id }],
        notDuplicate: true,
      });
      if (result.result !== "created") throw new Error("duplicate");
      await t
        .admin()
        .admin.queue.decide({ kind: "lecture", id: result.lecture.id, decision: "reject" });
      await tick();
      expect(submitted()).toEqual([]);
    });

    it("Proposals from On Hold accounts are not announced", async () => {
      const place = await seedPlace(t.db);
      const ustadz = await seedSpeaker(t.db);
      await follower([{ kind: "speaker", id: ustadz.id }], "follows-speaker");
      await t.user({ onHold: true }).lecture.propose({
        placeId: place.id,
        title: "Fiqih Muamalah",
        pattern: { kind: "weekly", days: ["saturday"] },
        timing: { kind: "fixed", time: "08:00" },
        speakers: [{ id: ustadz.id }],
        notDuplicate: true,
      });
      await tick();
      expect(submitted()).toEqual([]);
    });
  });

  describe("reminder 1 hour before an Occurrence", () => {
    it("is sent once per Occurrence, about 1 hour before it starts, to followers", async () => {
      const { place, lecture } = await wednesdayLecture();
      await follower([{ kind: "place", id: place.id }], "community");
      await follower([], "not-following");

      t.clock.set(`${WEDNESDAY}T18:20:00+07:00`);
      await tick();
      expect(submitted()).toEqual([]);

      t.clock.set(`${WEDNESDAY}T18:30:00+07:00`);
      await tick();
      t.clock.set(`${WEDNESDAY}T18:31:00+07:00`);
      await tick();
      t.clock.set(`${WEDNESDAY}T19:00:00+07:00`);
      await tick();
      expect(submitted()).toEqual([
        expect.objectContaining({
          to: "https://push.test/community",
          title: "1 jam lagi: Tafsir Juz 'Amma",
          body: "19:30 WIB di Masjid Al Ikhlas · Ust. Ahmad Fauzan",
          url: `/kajian/${lecture.id}`,
        }),
      ]);
    });

    it("is not sent for a cancelled Occurrence", async () => {
      const { place, lecture } = await wednesdayLecture();
      await follower([{ kind: "place", id: place.id }], "community");
      await seedException(t.db, {
        lectureId: lecture.id,
        occurrenceDate: WEDNESDAY,
        kind: "cancelled",
        status: "verified",
      });
      t.clock.set(`${WEDNESDAY}T18:30:00+07:00`);
      await tick();
      expect(submitted()).toEqual([]);
    });

    it("follows time changes and a followed substitute Speaker", async () => {
      const { lecture } = await wednesdayLecture();
      const replacement = await seedSpeaker(t.db, { name: "Budi Santoso", honorific: "Ustadz" });
      await follower([{ kind: "speaker", id: replacement.id }], "follows-fill-in");
      await seedException(t.db, {
        lectureId: lecture.id,
        occurrenceDate: WEDNESDAY,
        kind: "speaker_changed",
        speakerIds: [replacement.id],
        status: "verified",
      });
      await seedException(t.db, {
        lectureId: lecture.id,
        occurrenceDate: WEDNESDAY,
        kind: "time_changed",
        time: "20:15",
        status: "verified",
      });

      t.clock.set(`${WEDNESDAY}T18:30:00+07:00`);
      await tick();
      expect(submitted()).toEqual([]);
      t.clock.set(`${WEDNESDAY}T19:15:00+07:00`);
      await tick();
      expect(submitted()).toEqual([
        expect.objectContaining({
          to: "https://push.test/follows-fill-in",
          body: "20:15 WIB di Masjid Al Ikhlas · Ust. Budi Santoso",
        }),
      ]);
    });

    it("Users who turn reminders off do not get them", async () => {
      const { place } = await wednesdayLecture();
      const community = await follower([{ kind: "place", id: place.id }], "community");
      await community.notification.updatePreferences({ kind: "reminder", on: false });
      t.clock.set(`${WEDNESDAY}T18:30:00+07:00`);
      await tick();
      expect(submitted()).toEqual([]);
    });
  });

  /** Another User proposes a new Lecture with `speakerId`, then an Admin approves it. */
  async function newLectureFrom(placeId: string, speakerId: string, title: string) {
    const result = await t.user().lecture.propose({
      placeId,
      title,
      pattern: { kind: "weekly", days: ["saturday"] },
      timing: { kind: "fixed", time: "08:00" },
      speakers: [{ id: speakerId }],
      notDuplicate: true,
    });
    if (result.result !== "created") throw new Error("duplicate");
    await t
      .admin()
      .admin.queue.decide({ kind: "lecture", id: result.lecture.id, decision: "approve" });
  }

  describe("limit of 3 per day", () => {
    it("morning new Lecture and Proposal Verified notifications do not use up the quota for evening Exceptions and reminders", async () => {
      t.clock.set(`${WEDNESDAY}T08:00:00+07:00`);
      const { place, ustadz, lecture } = await wednesdayLecture();
      const community = await follower(
        [
          { kind: "place", id: place.id },
          { kind: "speaker", id: ustadz.id },
        ],
        "community",
      );
      const mine = await proposeLecture(community, place.id, "Usulanku");
      await t.admin().admin.queue.decide({ kind: "lecture", id: mine, decision: "approve" });
      await newLectureFrom(place.id, ustadz.id, "Kajian Baru Satu");
      await newLectureFrom(place.id, ustadz.id, "Kajian Baru Dua");
      await tick();
      // Low priority ones together get only one per day.
      expect(submitted().map((p) => p.title)).toEqual(["Usulanmu Terverifikasi"]);

      t.clock.set(`${WEDNESDAY}T12:00:00+07:00`);
      await newLectureFrom(place.id, ustadz.id, "Kajian Baru Tiga");
      await tick();
      expect(submitted()).toHaveLength(1);

      t.clock.set(`${WEDNESDAY}T18:30:00+07:00`);
      const recorder = await trustedUser(place.id);
      await recorder.exception.record({
        lectureId: lecture.id,
        date: "2026-12-23",
        kind: "cancelled",
      });
      await tick();
      expect(submitted().map((p) => p.title)).toEqual([
        "Usulanmu Terverifikasi",
        "Libur: Tafsir Juz 'Amma",
        "1 jam lagi: Tafsir Juz 'Amma",
      ]);
    });

    it("prioritises Exception > reminder > Proposal Verified > new Lecture", async () => {
      t.clock.set(`${WEDNESDAY}T18:30:00+07:00`);
      const { place, ustadz, lecture } = await wednesdayLecture();
      const community = await follower(
        [
          { kind: "place", id: place.id },
          { kind: "speaker", id: ustadz.id },
        ],
        "community",
      );
      await newLectureFrom(place.id, ustadz.id, "Kajian Baru Satu");
      await newLectureFrom(place.id, ustadz.id, "Kajian Baru Dua");
      const mine = await proposeLecture(community, place.id, "Usulanku");
      await t.admin().admin.queue.decide({ kind: "lecture", id: mine, decision: "approve" });
      const recorder = await trustedUser(place.id);
      await recorder.exception.record({
        lectureId: lecture.id,
        date: "2026-12-23",
        kind: "cancelled",
      });

      // The reminder for the 19:30 Occurrence joins the queue in the same round.
      await tick();
      expect(submitted().map((p) => p.title)).toEqual([
        "Libur: Tafsir Juz 'Amma",
        "1 jam lagi: Tafsir Juz 'Amma",
        "Usulanmu Terverifikasi",
      ]);

      // Nothing more for the rest of that day, including the new Lecture skipped earlier.
      await newLectureFrom(place.id, ustadz.id, "Kajian Baru Tiga");
      t.clock.set(`${WEDNESDAY}T23:59:00+07:00`);
      await tick();
      expect(submitted()).toHaveLength(3);

      // The next day (WIB) the quota comes back.
      t.clock.set("2026-12-17T00:00:00+07:00");
      await newLectureFrom(place.id, ustadz.id, "Kajian Baru Empat");
      await tick();
      expect(
        submitted()
          .slice(3)
          .map((p) => p.body),
      ).toEqual(["Kajian Baru Empat · Setiap Sabtu · 08:00 WIB · Masjid Al Ikhlas"]);
    });
  });
});

import type { RouterClient } from "@orpc/server";
import { users } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedException, seedLecture, seedPlace, seedSpeaker } from "./support/seed.ts";

type Client = RouterClient<AppRouter>;
type Kind = Parameters<Client["proposal"]["withdraw"]>[0]["kind"];
type SpeakerInput = Parameters<Client["lecture"]["propose"]>[0]["speakers"];

// Default test clock: Tuesday 2026-12-15 19:00 WIB. The sample Lectures here are every Wednesday 19:30.
const WEDNESDAY = "2026-12-16";
const NEAR_ISTIQLAL = { kind: "coordinates", lat: -6.17, lng: 106.83 } as const;
const JAKARTA_BOUNDS = { west: 106.8, south: -6.2, east: 106.85, north: -6.15 };
const ALREADY_VERIFIED = "Data ini sudah Terverifikasi, jadi tidak bisa ditarik lagi";

async function proposeLecture(
  client: Client,
  placeId: string,
  title: string,
  speakers: SpeakerInput = [],
) {
  const result = await client.lecture.propose({
    placeId,
    title,
    pattern: { kind: "weekly", days: ["wednesday"] },
    timing: { kind: "fixed", time: "19:30" },
    speakers,
    notDuplicate: true,
  });
  if (result.result !== "created") throw new Error("duplicate");
  return result.lecture.id;
}

const newSpeaker = (name: string) => ({ new: { name, honorific: "Ustadz" } });

describe("proposal.withdraw", () => {
  const t = useSeam1();

  /** A User with a row in the DB, to act as the proposer of seeded data. */
  async function account() {
    const client = t.user();
    const { id } = (await client.profile.me())!;
    return { client, id };
  }

  const queueCount = async (kind: string) =>
    (await t.admin().admin.queue.summary()).find((queue) => queue.kind === kind)?.count;
  const speakerNames = async (q: string) =>
    (await t.anonymous().speaker.search({ q })).map((speaker) => speaker.name);

  const speakerId = async (name: string) =>
    (await t.anonymous().speaker.search({ q: name }))[0]!.id;

  const setOnHold = (id: string, onHold: boolean) =>
    t.db.update(users).set({ onHold }).where(eq(users.id, id));

  describe("visibility", () => {
    it("a withdrawn Lecture disappears from every public result and the Admin queue", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const ustadz = await seedSpeaker(t.db, { name: "Abdullah Hakim", status: "verified" });
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, "Kajian Riyadhus Shalihin", [
        { id: ustadz.id },
      ]);
      const follower = t.user();
      await follower.follow.add({ kind: "place", id: place.id });

      const nearby = async () =>
        (
          await t.anonymous().occurrence.nearby({ from: NEAR_ISTIQLAL, date: WEDNESDAY })
        ).occurrences.map((occurrence) => occurrence.lecture.id);
      const myLectures = async () =>
        (await follower.myLectures.week({})).days.flatMap((day) =>
          day.groups.flatMap((group) => group.occurrences.map(({ lecture }) => lecture.id)),
        );
      const pins = async () =>
        (await t.anonymous().map.places({ bounds: JAKARTA_BOUNDS, zoom: 15 })).places.map(
          (pin) => pin.hasLecture,
        );
      expect(await nearby()).toEqual([id]);
      expect(await myLectures()).toEqual([id]);
      expect(await pins()).toEqual([true]);
      expect(await queueCount("lecture")).toBe(1);

      expect(await proposer.proposal.withdraw({ kind: "lecture", id })).toEqual({
        status: "withdrawn",
      });

      await expect(t.anonymous().share.lecture({ id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(detail.lectures).toEqual([]);
      expect(detail.speakers).toEqual([]);
      expect(await nearby()).toEqual([]);
      expect(await myLectures()).toEqual([]);
      expect(await pins()).toEqual([false]);
      expect((await t.anonymous().search.combined({ q: "riyadhus shalihin" })).lectures).toEqual(
        [],
      );
      expect((await t.anonymous().speaker.profile({ id: ustadz.id })).lectures).toEqual([]);
      expect(await queueCount("lecture")).toBe(0);
      expect(
        await t.user().lecture.checkDuplicates({
          placeId: place.id,
          pattern: { kind: "weekly", days: ["wednesday"] },
          timing: { kind: "fixed", time: "19:30" },
        }),
      ).toEqual([]);
      expect(await t.user().confirmation.view({ kind: "lecture", ids: [id] })).toEqual([]);
    });

    it("a withdrawn Place disappears from the map, detail, search, duplicates and the queue", async () => {
      const proposer = t.user();
      const input = {
        kind: "building",
        name: "Aula Serbaguna Cempaka",
        location: { lat: -6.1702, lng: 106.8313 },
      } as const;
      const result = await proposer.place.propose(input);
      if (result.result !== "created") throw new Error("duplicate");
      const { id } = result.place;
      const pins = async () =>
        (await t.anonymous().map.places({ bounds: JAKARTA_BOUNDS, zoom: 15 })).places.map(
          (pin) => pin.id,
        );
      expect(await pins()).toEqual([id]);
      expect(await queueCount("place")).toBe(1);

      await proposer.proposal.withdraw({ kind: "place", id });

      expect(await pins()).toEqual([]);
      for (const gone of [
        () => t.anonymous().place.detail({ id }),
        () => t.anonymous().share.place({ id }),
        () => t.user().follow.add({ kind: "place", id }),
      ]) {
        await expect(gone()).rejects.toMatchObject({ code: "NOT_FOUND" });
      }
      expect((await t.anonymous().search.combined({ q: "aula cempaka" })).places).toEqual([]);
      expect(await queueCount("place")).toBe(0);
      // Someone else can enter the same Place again without a duplicate prompt.
      expect((await t.user().place.propose(input)).result).toBe("created");
    });

    it("a withdrawn Exception no longer changes its Occurrence", async () => {
      const proposer = await account();
      const place = await seedPlace(t.db);
      const lecture = await seedLecture(t.db, {
        placeId: place.id,
        pattern: { kind: "weekly", days: ["wednesday"] },
      });
      const exception = await seedException(t.db, {
        lectureId: lecture.id,
        occurrenceDate: WEDNESDAY,
        kind: "cancelled",
        proposerId: proposer.id,
      });
      const occurrence = async () =>
        (await t.anonymous().place.detail({ id: place.id })).lectures[0]!.occurrences[0]!;
      expect((await occurrence()).cancelled).toBe(true);
      expect(await queueCount("exception")).toBe(1);

      await proposer.client.proposal.withdraw({ kind: "exception", id: exception.id });

      expect(await occurrence()).toMatchObject({ cancelled: false, exceptions: [] });
      expect(await queueCount("exception")).toBe(0);
    });

    it("a withdrawn Edit Proposal leaves the data unchanged and its note disappears", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const proposer = t.user();
      const input = { placeId: place.id, name: "Masjid Al Ikhlash" };
      const { editProposal } = await proposer.editProposal.proposePlace(input);
      expect(await queueCount("edit_proposal")).toBe(1);

      await proposer.proposal.withdraw({ kind: "edit_proposal", id: editProposal.id });

      expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
      expect((await t.anonymous().place.detail({ id: place.id })).name).toBe("Masjid Al Ikhlas");
      expect(await queueCount("edit_proposal")).toBe(0);
      // The same edit can be proposed again.
      expect((await t.user().editProposal.proposePlace(input)).result).toBe("created");
    });
  });

  describe("who and when", () => {
    /** One Proposed item of each kind by the same proposer, on seeded Verified data. */
    async function oneOfEach(proposer: Awaited<ReturnType<typeof account>>) {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const lecture = await seedLecture(t.db, {
        placeId: place.id,
        pattern: { kind: "weekly", days: ["wednesday"] },
      });
      const exception = await seedException(t.db, {
        lectureId: lecture.id,
        occurrenceDate: WEDNESDAY,
        kind: "cancelled",
        proposerId: proposer.id,
      });
      const newPlace = await seedPlace(t.db, {
        name: "Aula Cempaka",
        status: "proposed",
        proposerId: proposer.id,
      });
      const { editProposal } = await proposer.client.editProposal.proposeLecture({
        lectureId: lecture.id,
        title: "Judul Baru",
      });
      return {
        lecture: await proposeLecture(proposer.client, place.id, "Kajian Usulan"),
        place: newPlace.id,
        exception: exception.id,
        edit_proposal: editProposal.id,
      } satisfies Record<Kind, string>;
    }
    const kinds: Kind[] = ["lecture", "place", "exception", "edit_proposal"];

    it.each(kinds)("%s: only its proposer can withdraw it, not even an Admin", async (kind) => {
      const proposer = await account();
      const { [kind]: id } = await oneOfEach(proposer);

      await expect(t.anonymous().proposal.withdraw({ kind, id })).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
      for (const other of [t.user(), t.admin()]) {
        await expect(other.proposal.withdraw({ kind, id })).rejects.toMatchObject({
          code: "FORBIDDEN",
          message: "Ini bukan Usulanmu",
        });
      }
      expect(await proposer.client.confirmation.view({ kind, ids: [id] })).toEqual([
        expect.objectContaining({ status: "proposed", myProposal: true }),
      ]);
    });

    it.each(kinds)("%s: Verified data cannot be withdrawn", async (kind) => {
      const proposer = await account();
      const { [kind]: id } = await oneOfEach(proposer);
      await t.admin().admin.queue.decide({ kind, id, decision: "approve", revision: 0 });

      await expect(proposer.client.proposal.withdraw({ kind, id })).rejects.toMatchObject({
        code: "CONFLICT",
        message: ALREADY_VERIFIED,
      });
    });

    it("Rejected, already withdrawn and missing data: NOT_FOUND", async () => {
      const proposer = await account();
      const { lecture, exception } = await oneOfEach(proposer);
      await t
        .admin()
        .admin.queue.decide({ kind: "lecture", id: lecture, decision: "reject", revision: 0 });
      await proposer.client.proposal.withdraw({ kind: "exception", id: exception });

      for (const target of [
        { kind: "lecture", id: lecture },
        { kind: "exception", id: exception },
        { kind: "place", id: crypto.randomUUID() },
      ] as const) {
        await expect(proposer.client.proposal.withdraw(target)).rejects.toMatchObject({
          code: "NOT_FOUND",
          message: "Usulan tidak ditemukan atau sudah tidak ditampilkan",
        });
      }
    });

    it("withdrawn data can no longer be confirmed or decided by an Admin", async () => {
      const proposer = await account();
      const { lecture: id } = await oneOfEach(proposer);
      await proposer.client.proposal.withdraw({ kind: "lecture", id });

      await expect(
        t.user().confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        t.admin().admin.queue.decide({ kind: "lecture", id, decision: "approve", revision: 0 }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });
  });

  describe("a Place with Lectures", () => {
    it("cannot be withdrawn while a Lecture there is visible", async () => {
      const proposer = await account();
      const place = await seedPlace(t.db, { status: "proposed", proposerId: proposer.id });
      const other = t.user();
      const lectureId = await proposeLecture(other, place.id, "Kajian Orang Lain");

      await expect(
        proposer.client.proposal.withdraw({ kind: "place", id: place.id }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
        message: "Tempat ini masih punya kajian, jadi tidak bisa ditarik",
      });
      expect((await t.anonymous().place.detail({ id: place.id })).lectures).toHaveLength(1);

      await other.proposal.withdraw({ kind: "lecture", id: lectureId });
      expect(await proposer.client.proposal.withdraw({ kind: "place", id: place.id })).toEqual({
        status: "withdrawn",
      });
    });

    it("nor while a Lecture there is hidden because its proposer is On Hold", async () => {
      const proposer = await account();
      const place = await seedPlace(t.db, { status: "proposed", proposerId: proposer.id });
      const other = await account();
      const lectureId = await proposeLecture(other.client, place.id, "Kajian Orang Lain");
      await setOnHold(other.id, true);
      expect((await t.anonymous().place.detail({ id: place.id })).lectures).toEqual([]);

      // Says why, but not whose Lecture it is or what it contains.
      await expect(
        proposer.client.proposal.withdraw({ kind: "place", id: place.id }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
        message:
          "Tempat ini masih dipakai kajian yang sedang tidak ditampilkan, jadi tidak bisa ditarik",
      });

      await t.admin().admin.onHold.restore({ userId: other.id });
      expect((await t.anonymous().share.lecture({ id: lectureId })).place.id).toBe(place.id);
    });

    it("a Lecture proposed at the same moment never ends up at a withdrawn Place", async () => {
      const proposer = await account();
      for (let i = 0; i < 5; i++) {
        const place = await seedPlace(t.db, { status: "proposed", proposerId: proposer.id });
        const other = t.user();
        const [lecture, withdrawal] = await Promise.allSettled([
          proposeLecture(other, place.id, `Kajian ${i}`),
          proposer.client.proposal.withdraw({ kind: "place", id: place.id }),
        ]);
        expect([lecture.status, withdrawal.status].toSorted()).toEqual(["fulfilled", "rejected"]);
      }
    });
  });

  describe("quota, On Hold and contributions", () => {
    it("a withdrawn Proposal and its new Speaker still count towards the daily quota", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, "Kajian Keliru", [
        { new: { name: "Fulan", honorific: "Ustadz" } },
      ]);
      expect(await proposer.proposal.quota()).toMatchObject({ used: 2, remaining: 18 });

      await proposer.proposal.withdraw({ kind: "lecture", id });

      expect(await proposer.proposal.quota()).toMatchObject({ used: 2, remaining: 18 });
    });

    it("withdrawn Proposals do not count as Rejected or as contributions", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const confirmer = t.user();
      for (let i = 0; i < 3; i++) {
        const id = await proposeLecture(proposer, place.id, `Kajian Ditarik ${i}`);
        await confirmer.confirmation.give({ kind: "lecture", id, value: "incorrect", revision: 0 });
        await proposer.proposal.withdraw({ kind: "lecture", id });
      }
      for (let i = 0; i < 2; i++) {
        const id = await proposeLecture(proposer, place.id, `Kajian Ditolak ${i}`);
        await confirmer.confirmation.give({ kind: "lecture", id, value: "incorrect", revision: 0 });
        await t
          .admin()
          .admin.queue.decide({ kind: "lecture", id, decision: "reject", revision: 0 });
      }

      // Three withdrawn and two Rejected: not On Hold, so new Proposals stay public.
      const id = await proposeLecture(proposer, place.id, "Kajian Berikutnya");
      expect((await t.anonymous().share.lecture({ id })).lecture.title).toBe("Kajian Berikutnya");
      expect(await t.admin().admin.onHold.list()).toEqual([]);
      const [item] = await t.admin().admin.queue.list({ kind: "lecture" });
      expect(item!.proposer).toMatchObject({ verified: 0, rejected: 2 });

      expect((await proposer.myContributions.summary()).count).toMatchObject({ lecture: 0 });
      // Only the "incorrect" Confirmations on the Rejected Lectures agree with an outcome.
      expect((await confirmer.myContributions.summary()).count).toMatchObject({ confirmation: 2 });
    });
  });

  describe("Speakers left unused", () => {
    it("a new Speaker is withdrawn with the only Lecture that uses them", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, "Kajian Keliru", [newSpeaker("Fulan")]);
      const fulan = await speakerId("Fulan");
      expect(await queueCount("speaker")).toBe(1);

      await proposer.proposal.withdraw({ kind: "lecture", id });

      expect(await speakerNames("Fulan")).toEqual([]);
      await expect(t.anonymous().speaker.profile({ id: fulan })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect((await t.anonymous().search.combined({ q: "Fulan" })).speakers).toEqual([]);
      expect(await queueCount("speaker")).toBe(0);
      const other = t.user();
      await expect(
        proposeLecture(other, place.id, "Kajian Lain", [{ id: fulan }]),
      ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Pemateri tidak ditemukan" });
    });

    it("a Speaker someone else's Lecture uses stays", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const other = t.user();
      const id = await proposeLecture(proposer, place.id, "Kajian Keliru", [newSpeaker("Fulan")]);
      await proposeLecture(other, place.id, "Kajian Lain", [{ id: await speakerId("Fulan") }]);

      await proposer.proposal.withdraw({ kind: "lecture", id });

      expect(await speakerNames("Fulan")).toEqual(["Fulan"]);
    });

    it("Speakers by someone else, and Verified ones, stay", async () => {
      const place = await seedPlace(t.db);
      const proposer = await account();
      const other = await account();
      const theirs = await seedSpeaker(t.db, { name: "Hasan", proposerId: other.id });
      const verified = await seedSpeaker(t.db, {
        name: "Budi",
        proposerId: proposer.id,
        status: "verified",
      });
      const id = await proposeLecture(proposer.client, place.id, "Kajian Keliru", [
        { id: theirs.id },
        { id: verified.id },
      ]);

      await proposer.client.proposal.withdraw({ kind: "lecture", id });

      expect(await speakerNames("Hasan")).toEqual(["Hasan"]);
      expect(await speakerNames("Budi")).toEqual(["Budi"]);
    });

    it("a substitute stays while a visible Exception uses them, and goes with the last one", async () => {
      const place = await seedPlace(t.db);
      const lecture = await seedLecture(t.db, {
        placeId: place.id,
        pattern: { kind: "weekly", days: ["wednesday"] },
      });
      const proposer = await account();
      const fulan = await seedSpeaker(t.db, { name: "Fulan", proposerId: proposer.id });
      const [first, second] = [
        await seedException(t.db, {
          lectureId: lecture.id,
          occurrenceDate: WEDNESDAY,
          kind: "speaker_changed",
          speakerIds: [fulan.id],
          proposerId: proposer.id,
        }),
        await seedException(t.db, {
          lectureId: lecture.id,
          occurrenceDate: "2026-12-23",
          kind: "speaker_changed",
          speakerIds: [fulan.id],
          proposerId: proposer.id,
        }),
      ];

      await proposer.client.proposal.withdraw({ kind: "exception", id: first.id });
      expect(await speakerNames("Fulan")).toEqual(["Fulan"]);

      await proposer.client.proposal.withdraw({ kind: "exception", id: second.id });
      expect(await speakerNames("Fulan")).toEqual([]);
    });

    it("a substitute on a withdrawn Lecture's own Exception goes with the Lecture", async () => {
      const place = await seedPlace(t.db);
      const proposer = await account();
      const id = await proposeLecture(proposer.client, place.id, "Kajian Keliru");
      const fulan = await seedSpeaker(t.db, { name: "Fulan", proposerId: proposer.id });
      await seedException(t.db, {
        lectureId: id,
        occurrenceDate: WEDNESDAY,
        kind: "speaker_changed",
        speakerIds: [fulan.id],
        proposerId: proposer.id,
      });

      await proposer.client.proposal.withdraw({ kind: "lecture", id });

      expect(await speakerNames("Fulan")).toEqual([]);
    });

    it("a Speaker in a pending Edit Proposal stays until that is withdrawn too", async () => {
      const place = await seedPlace(t.db);
      const lecture = await seedLecture(t.db, { placeId: place.id });
      const proposer = t.user();
      const { editProposal } = await proposer.editProposal.proposeLecture({
        lectureId: lecture.id,
        speakers: [newSpeaker("Fulan")],
      });
      const id = await proposeLecture(proposer, place.id, "Kajian Keliru", [
        { id: await speakerId("Fulan") },
      ]);

      await proposer.proposal.withdraw({ kind: "lecture", id });
      expect(await speakerNames("Fulan")).toEqual(["Fulan"]);

      await proposer.proposal.withdraw({ kind: "edit_proposal", id: editProposal.id });
      expect(await speakerNames("Fulan")).toEqual([]);
    });

    it.each(["lecture", "exception", "edit_proposal"] as const)(
      "%s hidden because its proposer is On Hold: the Speaker it uses stays",
      async (kind) => {
        const place = await seedPlace(t.db);
        const proposer = await account();
        const other = await account();
        const id = await proposeLecture(proposer.client, place.id, "Kajian Keliru", [
          newSpeaker("Fulan"),
        ]);
        const fulan = await speakerId("Fulan");
        const lecture = await seedLecture(t.db, {
          placeId: place.id,
          pattern: { kind: "weekly", days: ["wednesday"] },
        });
        if (kind === "lecture") {
          await proposeLecture(other.client, place.id, "Kajian Lain", [{ id: fulan }]);
        } else if (kind === "exception") {
          await seedException(t.db, {
            lectureId: lecture.id,
            occurrenceDate: WEDNESDAY,
            kind: "speaker_changed",
            speakerIds: [fulan],
            proposerId: other.id,
          });
        } else {
          await other.client.editProposal.proposeLecture({
            lectureId: lecture.id,
            speakers: [{ id: fulan }],
          });
        }
        await setOnHold(other.id, true);

        await proposer.client.proposal.withdraw({ kind: "lecture", id });

        expect(await speakerNames("Fulan")).toEqual(["Fulan"]);
      },
    );

    it("a Speaker used at a Place that is hidden because its proposer is On Hold stays", async () => {
      const place = await seedPlace(t.db);
      const proposer = await account();
      const other = await account();
      const hidden = await seedPlace(t.db, { status: "proposed", proposerId: other.id });
      const id = await proposeLecture(proposer.client, place.id, "Kajian Keliru", [
        newSpeaker("Fulan"),
      ]);
      const third = t.user();
      await proposeLecture(third, hidden.id, "Kajian Lain", [{ id: await speakerId("Fulan") }]);
      await setOnHold(other.id, true);

      await proposer.client.proposal.withdraw({ kind: "lecture", id });

      expect(await speakerNames("Fulan")).toEqual(["Fulan"]);
    });

    it("follows merges: a pending Edit Proposal still names the merged Speaker", async () => {
      const place = await seedPlace(t.db);
      const lecture = await seedLecture(t.db, { placeId: place.id });
      const proposer = await account();
      const { editProposal } = await proposer.client.editProposal.proposeLecture({
        lectureId: lecture.id,
        speakers: [newSpeaker("Fulan")],
      });
      const target = await seedSpeaker(t.db, { name: "Hasan Basri", proposerId: proposer.id });
      const id = await proposeLecture(proposer.client, place.id, "Kajian Keliru", [
        { id: target.id },
      ]);
      await t
        .admin()
        .admin.speaker.merge({ sourceId: await speakerId("Fulan"), targetId: target.id });

      await proposer.client.proposal.withdraw({ kind: "lecture", id });
      expect(await speakerNames("Hasan Basri")).toEqual(["Hasan Basri"]);

      await proposer.client.proposal.withdraw({ kind: "edit_proposal", id: editProposal.id });
      expect(await speakerNames("Hasan Basri")).toEqual([]);
    });
  });
});

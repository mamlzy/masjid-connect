import { readFileSync } from "node:fs";

import type { RouterClient } from "@orpc/server";
import { communityPhotos, confirmations } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedPlace } from "./support/seed.ts";

type Client = RouterClient<AppRouter>;

// Default test clock: Tuesday 2026-12-15 19:00 WIB.

const earnedBadges = async (client: Client) =>
  (await client.myContributions.summary()).badges
    .filter((badge) => badge.earned)
    .map((badge) => badge.kind);

async function proposePlace(proposer: Client, name: string, lng: number) {
  const result = await proposer.place.propose({
    kind: "building",
    name,
    location: { lat: -6.3, lng },
  });
  if (result.result !== "created") throw new Error("duplicate");
  return result.place.id;
}

const watchfulEye = async (client: Client) =>
  (await client.myContributions.summary()).badges.find((badge) => badge.kind === "watchful_eye")!;

const file = () =>
  new File([readFileSync(new URL("./fixtures/photos/small.webp", import.meta.url))], "f.webp", {
    type: "image/webp",
  });

describe("Badges & My Contributions", () => {
  const t = useSeam1();

  let placeOrder = 0;
  /** A new Verified Place, far enough apart that Proposed Lectures are not treated as duplicates. */
  const newPlace = () => {
    placeOrder += 1;
    return seedPlace(t.db, {
      name: `Masjid ${placeOrder}`,
      location: { x: 106.8 + placeOrder * 0.01, y: -6.2 },
    });
  };

  /** A Proposed Lecture by `proposer` at a new Place. */
  async function proposeLecture(proposer: Client): Promise<string> {
    const place = await newPlace();
    const result = await proposer.lecture.propose({
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [],
    });
    if (result.result !== "created") throw new Error("duplicate");
    return result.lecture.id;
  }

  type QueueKind = Parameters<Client["admin"]["queue"]["decide"]>[0]["kind"];
  const approve = (kind: QueueKind, id: string) =>
    t.admin().admin.queue.decide({ kind, id, decision: "approve", revision: 0 });
  const reject = (kind: QueueKind, id: string) =>
    t.admin().admin.queue.decide({ kind, id, decision: "reject", revision: 0 });

  it("a new User has no contributions or Badges yet", async () => {
    const me = await t.user().myContributions.summary();

    expect(me.count).toEqual({
      lecture: 0,
      place: 0,
      exception: 0,
      editProposal: 0,
      confirmation: 0,
      photo: 0,
    });
    expect(
      me.badges.map((badge) => [
        badge.kind,
        badge.name,
        badge.threshold,
        badge.progress,
        badge.earned,
      ]),
    ).toEqual([
      ["first_step", "Langkah Pertama", 1, 0, false],
      ["pathfinder", "Penunjuk Jalan", 1, 0, false],
      ["watchful_eye", "Mata Jamaah", 10, 0, false],
      ["scribe", "Pencatat Majelis", 10, 0, false],
      ["photographer", "Juru Foto", 10, 0, false],
      ["news_keeper", "Penjaga Kabar", 5, 0, false],
    ]);
    expect(me.badges.every((badge) => badge.earnedAt === null)).toBe(true);
  });

  it("anonymous visitors must sign in to see My Contributions", async () => {
    await expect(t.anonymous().myContributions.summary()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  describe("first_step", () => {
    it("is earned when your own Proposed Lecture is Verified through Confirmations", async () => {
      const me = t.user();
      const lectureId = await proposeLecture(me);
      expect(await earnedBadges(me)).toEqual([]);

      for (let i = 0; i < 3; i++) {
        await t
          .user()
          .confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 });
      }

      const contributions = await me.myContributions.summary();
      expect(contributions.count.lecture).toBe(1);
      expect(await earnedBadges(me)).toEqual(["first_step"]);
      expect(contributions.badges[0]!.earnedAt).not.toBeNull();
    });

    it("is earned when an Admin approves your own Proposed Lecture", async () => {
      const me = t.user();
      await approve("lecture", await proposeLecture(me));

      expect(await earnedBadges(me)).toEqual(["first_step"]);
    });

    it("Proposals not yet Verified or Rejected do not count", async () => {
      const me = t.user();
      await proposeLecture(me);
      await reject("lecture", await proposeLecture(me));

      const contributions = await me.myContributions.summary();
      expect(contributions.count.lecture).toBe(0);
      expect(await earnedBadges(me)).toEqual([]);
    });
  });

  describe("pathfinder", () => {
    it("is earned when your own new Proposed Place is Verified", async () => {
      const me = t.user();
      const placeId = await proposePlace(me, "Aula Pemuda", 106.81);
      expect(await earnedBadges(me)).toEqual([]);

      await approve("place", placeId);

      expect((await me.myContributions.summary()).count.place).toBe(1);
      expect(await earnedBadges(me)).toEqual(["pathfinder"]);
    });

    it("Rejected Places do not count", async () => {
      const me = t.user();
      await reject("place", await proposePlace(me, "Aula Palsu", 106.82));

      expect((await me.myContributions.summary()).count.place).toBe(0);
      expect(await earnedBadges(me)).toEqual([]);
    });
  });

  describe("scribe", () => {
    it("is earned at the 10th Verified Lecture, not revoked when a Lecture is Discontinued", async () => {
      const me = t.user();
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) ids.push(await proposeLecture(me));
      for (const id of ids.slice(0, 9)) await approve("lecture", id);

      let contributions = await me.myContributions.summary();
      expect(contributions.count.lecture).toBe(9);
      expect(contributions.badges.find((badge) => badge.kind === "scribe")).toMatchObject({
        progress: 9,
        earned: false,
      });

      await approve("lecture", ids[9]!);
      expect(await earnedBadges(me)).toEqual(["first_step", "scribe"]);

      await t.admin().admin.lecture.discontinue({ id: ids[0]! });
      contributions = await me.myContributions.summary();
      expect(contributions.count.lecture).toBe(9);
      expect(await earnedBadges(me)).toEqual(["first_step", "scribe"]);
    });
  });

  describe("watchful_eye", () => {
    it("counts Confirmations that agree with the final outcome", async () => {
      const proposer = t.user();
      const me = t.user();
      const correct = (id: string) =>
        me.confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });
      const incorrect = (id: string) =>
        me.confirmation.give({ kind: "lecture", id, value: "incorrect", revision: 0 });

      // Agreeing: correct → Verified (8x), incorrect → Rejected (1x).
      for (let i = 0; i < 8; i++) {
        const id = await proposeLecture(proposer);
        await correct(id);
        await approve("lecture", id);
      }
      const fake = await proposeLecture(proposer);
      await incorrect(fake);
      await reject("lecture", fake);
      // Disagreeing: correct → Rejected, incorrect → Verified. Pending: not counted yet.
      const incorrect1 = await proposeLecture(proposer);
      await correct(incorrect1);
      await reject("lecture", incorrect1);
      const incorrect2 = await proposeLecture(proposer);
      await incorrect(incorrect2);
      await approve("lecture", incorrect2);
      await correct(await proposeLecture(proposer));

      expect((await me.myContributions.summary()).count.confirmation).toBe(9);
      expect(await watchfulEye(me)).toMatchObject({ progress: 9, earned: false });

      // The 10th agreeing Confirmation, on a Proposed Place that then becomes Verified.
      const place = await proposer.place.propose({
        kind: "building",
        name: "Aula Pemuda",
        location: { lat: -6.3, lng: 106.81 },
      });
      if (place.result !== "created") throw new Error("duplicate");
      await me.confirmation.give({
        kind: "place",
        id: place.place.id,
        value: "correct",
        revision: 0,
      });
      await approve("place", place.place.id);

      expect(await watchfulEye(me)).toMatchObject({ progress: 10, earned: true });
      expect(await earnedBadges(me)).toEqual(["watchful_eye"]);
    });

    it("Confirmations on already Verified data are rejected, so they cannot be farmed", async () => {
      const proposer = t.user();
      const me = t.user();
      for (let i = 0; i < 10; i++) {
        const id = await proposeLecture(proposer);
        await approve("lecture", id);
        await expect(
          me.confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
      }
      // Places from OpenStreetMap are Verified right away.
      const osm = await newPlace();
      await expect(
        me.confirmation.give({ kind: "place", id: osm.id, value: "correct", revision: 0 }),
      ).rejects.toMatchObject({ code: "CONFLICT" });

      expect(await watchfulEye(me)).toMatchObject({ progress: 0, earned: false });
    });

    it("is not revoked even if progress later drops", async () => {
      const proposer = t.user();
      const me = t.user();
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) {
        const id = await proposeLecture(proposer);
        await me.confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });
        await approve("lecture", id);
        ids.push(id);
      }
      // After the decision, a Confirmation cannot be changed through the app.
      await expect(
        me.confirmation.give({ kind: "lecture", id: ids[0]!, value: "incorrect", revision: 0 }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      // E.g. old data that no longer agrees: progress drops, the Badge stays.
      await t.db
        .update(confirmations)
        .set({ verdict: "incorrect" })
        .where(eq(confirmations.targetId, ids[0]!));

      expect(await watchfulEye(me)).toMatchObject({ progress: 9, earned: true });
    });
  });

  describe("photographer", () => {
    it("is earned at the 10th Community Photo and not revoked when a photo is removed", async () => {
      const place = await newPlace();
      const me = t.user();
      const photoIds: string[] = [];
      const uploadFive = async () => {
        for (let i = 0; i < 5; i++) {
          photoIds.push((await me.photo.upload({ placeId: place.id, file: file() })).id);
        }
      };
      // Limit of 5 photos per 24 hours: upload over two days.
      await uploadFive();
      expect(await earnedBadges(me)).toEqual([]);
      t.clock.advance(25 * 60 * 60_000);
      await uploadFive();

      expect((await me.myContributions.summary()).count.photo).toBe(10);
      expect(await earnedBadges(me)).toEqual(["photographer"]);

      // An Admin removes the photo (#19 has no procedure for it yet): straight to the table.
      await t.db
        .update(communityPhotos)
        .set({ status: "removed" })
        .where(eq(communityPhotos.id, photoIds[0]!));
      expect((await me.myContributions.summary()).count.photo).toBe(9);
      expect(await earnedBadges(me)).toEqual(["photographer"]);
    });
  });

  describe("news_keeper", () => {
    it("is earned at the 5th Verified Exception; pending and Rejected do not count", async () => {
      const place = await newPlace();
      const wednesday = await seedLecture(t.db, {
        placeId: place.id,
        pattern: { kind: "weekly", days: ["wednesday"] },
      });
      const thursday = await seedLecture(t.db, {
        placeId: place.id,
        pattern: { kind: "weekly", days: ["thursday"] },
      });
      // Requirement to record Exceptions: one Verified Proposal.
      const me = t.user();
      await approve("lecture", await proposeLecture(me));
      const cancelled = async (lectureId: string, date: string) => {
        const result = await me.exception.record({ lectureId, date, kind: "cancelled" });
        return result.exception.id;
      };

      const wednesdayIds: string[] = [];
      for (const date of ["2026-12-16", "2026-12-23", "2026-12-30", "2027-01-06", "2027-01-13"]) {
        wednesdayIds.push(await cancelled(wednesday.id, date));
      }
      await cancelled(thursday.id, "2026-12-17");
      await reject("exception", await cancelled(thursday.id, "2026-12-24"));
      for (const id of wednesdayIds.slice(0, 4)) await approve("exception", id);

      expect((await me.myContributions.summary()).count.exception).toBe(4);
      expect(await earnedBadges(me)).toEqual(["first_step"]);

      await approve("exception", wednesdayIds[4]!);

      expect((await me.myContributions.summary()).count.exception).toBe(5);
      expect(await earnedBadges(me)).toEqual(["first_step", "news_keeper"]);
    });
  });

  it("Verified Edit Proposals count as contributions too", async () => {
    const place = await newPlace();
    const lecture = await seedLecture(t.db, { placeId: place.id, title: "Kajian Lama" });
    const me = t.user();
    const edit = await me.editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Kajian Baru",
    });
    if (edit.result !== "created") throw new Error("already exists");
    expect((await me.myContributions.summary()).count.editProposal).toBe(0);

    await approve("edit_proposal", edit.editProposal.id);

    expect((await me.myContributions.summary()).count.editProposal).toBe(1);
  });

  describe("public profile", () => {
    it("shows earned Badges, in display order", async () => {
      const me = t.user({ displayName: "Fulan" });
      const place = await me.place.propose({
        kind: "building",
        name: "Aula Pemuda",
        location: { lat: -6.3, lng: 106.81 },
      });
      if (place.result !== "created") throw new Error("duplicate");
      await approve("place", place.place.id);
      await approve("lecture", await proposeLecture(me));
      const { id } = (await me.profile.me())!;

      const profile = await t.anonymous().profile.public({ id });

      expect(profile).toEqual({
        id,
        displayName: "Fulan",
        badges: [
          { kind: "first_step", name: "Langkah Pertama", earnedAt: expect.any(String) },
          { kind: "pathfinder", name: "Penunjuk Jalan", earnedAt: expect.any(String) },
        ],
      });
    });
  });
});

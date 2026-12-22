import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.

describe("confirmation", () => {
  const t = useSeam1();

  /** A Proposed Lecture (Wednesday 19:30) by `proposer`, at a Verified Place. */
  async function lectureProposal(proposer = t.user()) {
    const place = await seedPlace(t.db);
    const result = await proposer.lecture.propose({
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [],
    });
    if (result.result !== "created") throw new Error("duplicate");
    return { place, lectureId: result.lecture.id };
  }

  /** Three incorrect Confirmations: score −3, Rejected. */
  async function reject(lectureId: string) {
    for (let i = 0; i < 3; i++) {
      await t
        .user()
        .confirmation.give({ kind: "lecture", id: lectureId, value: "incorrect", revision: 0 });
    }
  }

  it("another User can give a correct Confirmation on a Proposed Lecture", async () => {
    const { lectureId } = await lectureProposal();

    const result = await t
      .user()
      .confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 });

    expect(result).toEqual({
      id: lectureId,
      status: "proposed",
      correct: 1,
      incorrect: 0,
      me: "correct",
      myProposal: false,
    });
  });

  it("an account has only one Confirmation per Proposal, and can change it", async () => {
    const { lectureId } = await lectureProposal();
    const voter = t.user();

    await voter.confirmation.give({
      kind: "lecture",
      id: lectureId,
      value: "correct",
      revision: 0,
    });
    await voter.confirmation.give({
      kind: "lecture",
      id: lectureId,
      value: "correct",
      revision: 0,
    });
    const changed = await voter.confirmation.give({
      kind: "lecture",
      id: lectureId,
      value: "incorrect",
      revision: 0,
    });

    expect(changed).toMatchObject({ correct: 0, incorrect: 1, me: "incorrect" });
  });

  it("the proposer cannot confirm their own Proposal", async () => {
    const proposer = t.user();
    const { lectureId } = await lectureProposal(proposer);

    await expect(
      proposer.confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Kamu tidak bisa mengonfirmasi Usulanmu sendiri",
    });
    const [compact] = await proposer.confirmation.view({ kind: "lecture", ids: [lectureId] });
    expect(compact).toMatchObject({ correct: 0, myProposal: true, me: null });
  });

  it("anonymous visitors must sign in to give a Confirmation", async () => {
    const { lectureId } = await lectureProposal();
    await expect(
      t
        .anonymous()
        .confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("a Proposed Lecture becomes Verified exactly at the third correct Confirmation", async () => {
    const { place, lectureId } = await lectureProposal();
    const give = () =>
      t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 });

    expect((await give()).status).toBe("proposed");
    expect((await give()).status).toBe("proposed");
    expect(await give()).toMatchObject({ status: "verified", correct: 3, incorrect: 0 });

    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures.map((lecture) => lecture.status)).toEqual(["verified"]);
  });

  it("Verified also needs a net score ≥ +3", async () => {
    const { lectureId } = await lectureProposal();
    const give = (value: "correct" | "incorrect") =>
      t.user().confirmation.give({ kind: "lecture", id: lectureId, value, revision: 0 });

    await give("incorrect");
    await give("correct");
    await give("correct");
    // 3 correct, 1 incorrect: score +2.
    expect(await give("correct")).toMatchObject({ status: "proposed", correct: 3, incorrect: 1 });
    expect(await give("correct")).toMatchObject({ status: "verified", correct: 4 });
  });

  it("a Proposal is Rejected exactly at a net score of −3", async () => {
    const { place, lectureId } = await lectureProposal();
    const give = (value: "correct" | "incorrect") =>
      t.user().confirmation.give({ kind: "lecture", id: lectureId, value, revision: 0 });

    await give("correct");
    await give("incorrect");
    await give("incorrect");
    expect(await give("incorrect")).toMatchObject({ status: "proposed", incorrect: 3 });
    expect(await give("incorrect")).toMatchObject({ status: "rejected", incorrect: 4 });

    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures).toEqual([]);
    // Rejected data can no longer be confirmed.
    await expect(give("correct")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  describe("thresholds in Settings", () => {
    it("defaults to 3 Confirmations and score +3, only an Admin can change them", async () => {
      expect(await t.anonymous().settings.thresholds()).toEqual({
        confirmationThreshold: 3,
        scoreThreshold: 3,
      });
      await expect(
        t.user().settings.updateThresholds({ confirmationThreshold: 1, scoreThreshold: 1 }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        t.admin().settings.updateThresholds({ confirmationThreshold: 0, scoreThreshold: 1 }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("new thresholds apply immediately to the next Confirmation", async () => {
      const { lectureId } = await lectureProposal();
      await t.admin().settings.updateThresholds({ confirmationThreshold: 2, scoreThreshold: 2 });
      expect(await t.anonymous().settings.thresholds()).toEqual({
        confirmationThreshold: 2,
        scoreThreshold: 2,
      });

      const give = () =>
        t
          .user()
          .confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 });
      expect((await give()).status).toBe("proposed");
      expect((await give()).status).toBe("verified");
    });

    it("lowered thresholds immediately move Proposals that already meet them", async () => {
      const { place, lectureId } = await lectureProposal();
      const other = await lectureProposal();
      await t
        .user()
        .confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 });
      await t
        .user()
        .confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 });
      await t.user().confirmation.give({
        kind: "lecture",
        id: other.lectureId,
        value: "incorrect",
        revision: 0,
      });

      await t.admin().settings.updateThresholds({ confirmationThreshold: 2, scoreThreshold: 1 });

      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(detail.lectures.map((lecture) => lecture.status)).toEqual(["verified"]);
      const rejected = await t.anonymous().place.detail({ id: other.place.id });
      expect(rejected.lectures).toEqual([]);
    });
  });

  it("a new Speaker becomes Verified along with their Lecture", async () => {
    const place = await seedPlace(t.db);
    const result = await t.user().lecture.propose({
      placeId: place.id,
      title: "Kajian Fiqih",
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [{ new: { name: "Abdul Somad", honorific: "Ustadz" } }],
    });
    if (result.result !== "created") throw new Error("duplicate");
    const speakerStatus = async () =>
      (await t.anonymous().place.detail({ id: place.id })).speakers.map(
        (speaker) => speaker.status,
      );

    for (let i = 0; i < 2; i++) {
      await t.user().confirmation.give({
        kind: "lecture",
        id: result.lecture.id,
        value: "correct",
        revision: 0,
      });
    }
    expect(await speakerStatus()).toEqual(["proposed"]);
    await t
      .user()
      .confirmation.give({ kind: "lecture", id: result.lecture.id, value: "correct", revision: 0 });
    expect(await speakerStatus()).toEqual(["verified"]);
  });

  describe("On Hold", () => {
    it("an account with 3 Rejected Proposals goes On Hold and its other Proposals are hidden", async () => {
      const proposer = t.user();
      const remaining = await lectureProposal(proposer);
      const rejected = [await lectureProposal(proposer), await lectureProposal(proposer)];
      const third = await lectureProposal(proposer);
      for (const proposal of rejected) await reject(proposal.lectureId);

      // Two Rejected: not On Hold yet, other Proposals still shown.
      expect((await t.anonymous().place.detail({ id: remaining.place.id })).lectures).toHaveLength(
        1,
      );

      await reject(third.lectureId);
      expect((await t.anonymous().place.detail({ id: remaining.place.id })).lectures).toEqual([]);
      await expect(
        t.user().confirmation.give({
          kind: "lecture",
          id: remaining.lectureId,
          value: "correct",
          revision: 0,
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("Confirmations from On Hold accounts are not counted", async () => {
      const { lectureId } = await lectureProposal();
      await t
        .user({ onHold: true })
        .confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 });
      await t
        .user()
        .confirmation.give({ kind: "lecture", id: lectureId, value: "correct", revision: 0 });

      const [compact] = await t
        .anonymous()
        .confirmation.view({ kind: "lecture", ids: [lectureId] });
      expect(compact).toMatchObject({ correct: 1, status: "proposed" });
    });
  });
});

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

describe("konfirmasi", () => {
  const t = useSeam1();

  /** Usulan Kajian (Rabu 19:30) milik `pengusul`, di Tempat Terverifikasi. */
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

  /** Tiga Konfirmasi tidak sesuai: skor −3, Ditolak. */
  async function reject(lectureId: string) {
    for (let i = 0; i < 3; i++) {
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "incorrect" });
    }
  }

  it("Pengguna lain bisa memberi Konfirmasi benar pada Usulan Kajian", async () => {
    const { lectureId } = await lectureProposal();

    const result = await t
      .user()
      .confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });

    expect(result).toEqual({
      id: lectureId,
      status: "proposed",
      correct: 1,
      incorrect: 0,
      me: "correct",
      myProposal: false,
    });
  });

  it("satu akun hanya punya satu Konfirmasi per Usulan, dan bisa diubah", async () => {
    const { lectureId } = await lectureProposal();
    const voter = t.user();

    await voter.confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
    await voter.confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
    const changed = await voter.confirmation.give({
      kind: "lecture",
      id: lectureId,
      value: "incorrect",
    });

    expect(changed).toMatchObject({ correct: 0, incorrect: 1, me: "incorrect" });
  });

  it("pengusul tidak bisa mengonfirmasi Usulannya sendiri", async () => {
    const proposer = t.user();
    const { lectureId } = await lectureProposal(proposer);

    await expect(
      proposer.confirmation.give({ kind: "lecture", id: lectureId, value: "correct" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Kamu tidak bisa mengonfirmasi Usulanmu sendiri",
    });
    const [compact] = await proposer.confirmation.view({ kind: "lecture", ids: [lectureId] });
    expect(compact).toMatchObject({ correct: 0, myProposal: true, me: null });
  });

  it("anonim harus masuk dulu untuk memberi Konfirmasi", async () => {
    const { lectureId } = await lectureProposal();
    await expect(
      t.anonymous().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("Usulan Kajian Terverifikasi tepat pada Konfirmasi benar ketiga", async () => {
    const { place, lectureId } = await lectureProposal();
    const give = () =>
      t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });

    expect((await give()).status).toBe("proposed");
    expect((await give()).status).toBe("proposed");
    expect(await give()).toMatchObject({ status: "verified", correct: 3, incorrect: 0 });

    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures.map((k) => k.status)).toEqual(["verified"]);
  });

  it("Terverifikasi juga butuh skor bersih ≥ +3", async () => {
    const { lectureId } = await lectureProposal();
    const give = (value: "correct" | "incorrect") =>
      t.user().confirmation.give({ kind: "lecture", id: lectureId, value });

    await give("incorrect");
    await give("correct");
    await give("correct");
    // 3 benar, 1 tidak sesuai: skor +2.
    expect(await give("correct")).toMatchObject({ status: "proposed", correct: 3, incorrect: 1 });
    expect(await give("correct")).toMatchObject({ status: "verified", correct: 4 });
  });

  it("Usulan Ditolak tepat pada skor bersih −3", async () => {
    const { place, lectureId } = await lectureProposal();
    const give = (value: "correct" | "incorrect") =>
      t.user().confirmation.give({ kind: "lecture", id: lectureId, value });

    await give("correct");
    await give("incorrect");
    await give("incorrect");
    expect(await give("incorrect")).toMatchObject({ status: "proposed", incorrect: 3 });
    expect(await give("incorrect")).toMatchObject({ status: "rejected", incorrect: 4 });

    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures).toEqual([]);
    // Data Ditolak tidak bisa dikonfirmasi lagi.
    await expect(give("correct")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  describe("ambang di Pengaturan", () => {
    it("default 3 Konfirmasi dan skor +3, hanya Admin yang bisa mengubah", async () => {
      expect(await t.anonymous().settings.threshold()).toEqual({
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

    it("ambang baru langsung berlaku untuk Konfirmasi berikutnya", async () => {
      const { lectureId } = await lectureProposal();
      await t.admin().settings.updateThresholds({ confirmationThreshold: 2, scoreThreshold: 2 });
      expect(await t.anonymous().settings.threshold()).toEqual({
        confirmationThreshold: 2,
        scoreThreshold: 2,
      });

      const give = () =>
        t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      expect((await give()).status).toBe("proposed");
      expect((await give()).status).toBe("verified");
    });

    it("ambang yang diturunkan langsung memindahkan Usulan yang sudah memenuhinya", async () => {
      const { place, lectureId } = await lectureProposal();
      const other = await lectureProposal();
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      await t
        .user()
        .confirmation.give({ kind: "lecture", id: other.lectureId, value: "incorrect" });

      await t.admin().settings.updateThresholds({ confirmationThreshold: 2, scoreThreshold: 1 });

      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(detail.lectures.map((k) => k.status)).toEqual(["verified"]);
      const rejected = await t.anonymous().place.detail({ id: other.place.id });
      expect(rejected.lectures).toEqual([]);
    });
  });

  it("Pemateri baru ikut Terverifikasi saat Kajian-nya Terverifikasi", async () => {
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
      (await t.anonymous().place.detail({ id: place.id })).speakers.map((p) => p.status);

    for (let i = 0; i < 2; i++) {
      await t
        .user()
        .confirmation.give({ kind: "lecture", id: result.lecture.id, value: "correct" });
    }
    expect(await speakerStatus()).toEqual(["proposed"]);
    await t.user().confirmation.give({ kind: "lecture", id: result.lecture.id, value: "correct" });
    expect(await speakerStatus()).toEqual(["verified"]);
  });

  describe("Ditahan", () => {
    it("akun dengan 3 Usulan Ditolak menjadi Ditahan dan Usulan lainnya tersembunyi", async () => {
      const proposer = t.user();
      const remaining = await lectureProposal(proposer);
      const rejected = [await lectureProposal(proposer), await lectureProposal(proposer)];
      const third = await lectureProposal(proposer);
      for (const u of rejected) await reject(u.lectureId);

      // Dua Ditolak: belum Ditahan, Usulan lain masih tampil.
      expect((await t.anonymous().place.detail({ id: remaining.place.id })).lectures).toHaveLength(
        1,
      );

      await reject(third.lectureId);
      expect((await t.anonymous().place.detail({ id: remaining.place.id })).lectures).toEqual([]);
      await expect(
        t.user().confirmation.give({ kind: "lecture", id: remaining.lectureId, value: "correct" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("Konfirmasi dari akun Ditahan tidak dihitung", async () => {
      const { lectureId } = await lectureProposal();
      await t
        .user({ onHold: true })
        .confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });

      const [compact] = await t
        .anonymous()
        .confirmation.view({ kind: "lecture", ids: [lectureId] });
      expect(compact).toMatchObject({ correct: 1, status: "proposed" });
    });
  });
});

import { readFileSync } from "node:fs";

import type { RouterClient } from "@orpc/server";
import { communityPhotos, confirmations } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedPlace } from "./support/seed.ts";

type Client = RouterClient<AppRouter>;

// Jam test default: Selasa 2026-12-15 19:00 WIB.

const earnedBadges = async (client: Client) =>
  (await client.contributions.me()).badges.filter((l) => l.earned).map((l) => l.kind);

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
  (await client.contributions.me()).badges.find((l) => l.kind === "watchful_eye")!;

const file = () =>
  new File([readFileSync(new URL("./fixtures/photos/small.webp", import.meta.url))], "f.webp", {
    type: "image/webp",
  });

describe("Lencana & Kontribusiku", () => {
  const t = useSeam1();

  let placeOrder = 0;
  /** Tempat Terverifikasi baru, berjauhan supaya Usulan Kajian tidak dianggap duplikat. */
  const newPlace = () => {
    placeOrder += 1;
    return seedPlace(t.db, {
      name: `Masjid ${placeOrder}`,
      location: { x: 106.8 + placeOrder * 0.01, y: -6.2 },
    });
  };

  /** Usulan Kajian milik `pengusul` di Tempat baru. */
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
    t.admin().admin.queue.decide({ kind, id, decision: "approve" });
  const reject = (kind: QueueKind, id: string) =>
    t.admin().admin.queue.decide({ kind, id, decision: "reject" });

  it("Pengguna baru belum punya kontribusi atau Lencana", async () => {
    const me = await t.user().contributions.me();

    expect(me.count).toEqual({
      lecture: 0,
      place: 0,
      exception: 0,
      editProposal: 0,
      confirmation: 0,
      photo: 0,
    });
    expect(me.badges.map((l) => [l.kind, l.name, l.threshold, l.progress, l.earned])).toEqual([
      ["first_step", "Langkah Pertama", 1, 0, false],
      ["pathfinder", "Penunjuk Jalan", 1, 0, false],
      ["watchful_eye", "Mata Jamaah", 10, 0, false],
      ["scribe", "Pencatat Majelis", 10, 0, false],
      ["photographer", "Juru Foto", 10, 0, false],
      ["news_keeper", "Penjaga Kabar", 5, 0, false],
    ]);
    expect(me.badges.every((l) => l.earnedAt === null)).toBe(true);
  });

  it("anonim harus masuk untuk melihat Kontribusiku", async () => {
    await expect(t.anonymous().contributions.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  describe("Langkah Pertama", () => {
    it("diraih saat Kajian usulan sendiri Terverifikasi lewat Konfirmasi", async () => {
      const me = t.user();
      const lectureId = await proposeLecture(me);
      expect(await earnedBadges(me)).toEqual([]);

      for (let i = 0; i < 3; i++) {
        await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      }

      const contributions = await me.contributions.me();
      expect(contributions.count.lecture).toBe(1);
      expect(await earnedBadges(me)).toEqual(["first_step"]);
      expect(contributions.badges[0]!.earnedAt).not.toBeNull();
    });

    it("diraih saat Admin menyetujui Kajian usulan sendiri", async () => {
      const me = t.user();
      await approve("lecture", await proposeLecture(me));

      expect(await earnedBadges(me)).toEqual(["first_step"]);
    });

    it("Usulan yang belum terverifikasi atau Ditolak tidak dihitung", async () => {
      const me = t.user();
      await proposeLecture(me);
      await reject("lecture", await proposeLecture(me));

      const contributions = await me.contributions.me();
      expect(contributions.count.lecture).toBe(0);
      expect(await earnedBadges(me)).toEqual([]);
    });
  });

  describe("Penunjuk Jalan", () => {
    it("diraih saat Tempat baru usulan sendiri Terverifikasi", async () => {
      const me = t.user();
      const placeId = await proposePlace(me, "Aula Pemuda", 106.81);
      expect(await earnedBadges(me)).toEqual([]);

      await approve("place", placeId);

      expect((await me.contributions.me()).count.place).toBe(1);
      expect(await earnedBadges(me)).toEqual(["pathfinder"]);
    });

    it("Tempat yang Ditolak tidak dihitung", async () => {
      const me = t.user();
      await reject("place", await proposePlace(me, "Aula Palsu", 106.82));

      expect((await me.contributions.me()).count.place).toBe(0);
      expect(await earnedBadges(me)).toEqual([]);
    });
  });

  describe("Pencatat Majelis", () => {
    it("diraih pada Kajian Terverifikasi ke-10, tidak dicabut saat Kajian Berhenti", async () => {
      const me = t.user();
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) ids.push(await proposeLecture(me));
      for (const id of ids.slice(0, 9)) await approve("lecture", id);

      let contributions = await me.contributions.me();
      expect(contributions.count.lecture).toBe(9);
      expect(contributions.badges.find((l) => l.kind === "scribe")).toMatchObject({
        progress: 9,
        earned: false,
      });

      await approve("lecture", ids[9]!);
      expect(await earnedBadges(me)).toEqual(["first_step", "scribe"]);

      await t.admin().admin.lecture.discontinue({ id: ids[0]! });
      contributions = await me.contributions.me();
      expect(contributions.count.lecture).toBe(9);
      expect(await earnedBadges(me)).toEqual(["first_step", "scribe"]);
    });
  });

  describe("Mata Jamaah", () => {
    it("dihitung dari Konfirmasi yang sejalan dengan hasil akhir", async () => {
      const proposer = t.user();
      const me = t.user();
      const correct = (id: string) =>
        me.confirmation.give({ kind: "lecture", id, value: "correct" });
      const incorrect = (id: string) =>
        me.confirmation.give({ kind: "lecture", id, value: "incorrect" });

      // Sejalan: benar → Terverifikasi (8x), tidak sesuai → Ditolak (1x).
      for (let i = 0; i < 8; i++) {
        const id = await proposeLecture(proposer);
        await correct(id);
        await approve("lecture", id);
      }
      const fake = await proposeLecture(proposer);
      await incorrect(fake);
      await reject("lecture", fake);
      // Tidak sejalan: benar → Ditolak, tidak sesuai → Terverifikasi. Menunggu: belum dihitung.
      const incorrect1 = await proposeLecture(proposer);
      await correct(incorrect1);
      await reject("lecture", incorrect1);
      const incorrect2 = await proposeLecture(proposer);
      await incorrect(incorrect2);
      await approve("lecture", incorrect2);
      await correct(await proposeLecture(proposer));

      expect((await me.contributions.me()).count.confirmation).toBe(9);
      expect(await watchfulEye(me)).toMatchObject({ progress: 9, earned: false });

      // Konfirmasi ke-10 yang sejalan, pada Usulan Tempat yang lalu Terverifikasi.
      const place = await proposer.place.propose({
        kind: "building",
        name: "Aula Pemuda",
        location: { lat: -6.3, lng: 106.81 },
      });
      if (place.result !== "created") throw new Error("duplicate");
      await me.confirmation.give({ kind: "place", id: place.place.id, value: "correct" });
      await approve("place", place.place.id);

      expect(await watchfulEye(me)).toMatchObject({ progress: 10, earned: true });
      expect(await earnedBadges(me)).toEqual(["watchful_eye"]);
    });

    it("Konfirmasi atas data yang sudah Terverifikasi ditolak, jadi tidak bisa dikumpulkan", async () => {
      const proposer = t.user();
      const me = t.user();
      for (let i = 0; i < 10; i++) {
        const id = await proposeLecture(proposer);
        await approve("lecture", id);
        await expect(
          me.confirmation.give({ kind: "lecture", id, value: "correct" }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
      }
      // Tempat dari OpenStreetMap langsung Terverifikasi.
      const osm = await newPlace();
      await expect(
        me.confirmation.give({ kind: "place", id: osm.id, value: "correct" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });

      expect(await watchfulEye(me)).toMatchObject({ progress: 0, earned: false });
    });

    it("tidak dicabut walau progresnya kemudian turun", async () => {
      const proposer = t.user();
      const me = t.user();
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) {
        const id = await proposeLecture(proposer);
        await me.confirmation.give({ kind: "lecture", id, value: "correct" });
        await approve("lecture", id);
        ids.push(id);
      }
      // Setelah keputusan, Konfirmasi tidak bisa diubah lewat aplikasi.
      await expect(
        me.confirmation.give({ kind: "lecture", id: ids[0]!, value: "incorrect" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      // Misal data lama yang tidak lagi sejalan: progres turun, Lencana tetap.
      await t.db
        .update(confirmations)
        .set({ verdict: "incorrect" })
        .where(eq(confirmations.targetId, ids[0]!));

      expect(await watchfulEye(me)).toMatchObject({ progress: 9, earned: true });
    });
  });

  describe("Juru Foto", () => {
    it("diraih pada Foto Jamaah ke-10 dan tidak dicabut saat foto dihapus", async () => {
      const place = await newPlace();
      const me = t.user();
      const photoIds: string[] = [];
      const uploadFive = async () => {
        for (let i = 0; i < 5; i++) {
          photoIds.push((await me.photo.upload({ placeId: place.id, file: file() })).id);
        }
      };
      // Batas 5 foto per 24 jam: unggah dalam dua hari.
      await uploadFive();
      expect(await earnedBadges(me)).toEqual([]);
      t.clock.advance(25 * 60 * 60_000);
      await uploadFive();

      expect((await me.contributions.me()).count.photo).toBe(10);
      expect(await earnedBadges(me)).toEqual(["photographer"]);

      // Admin menghapus foto (#19 belum punya prosedurnya): langsung ke tabel.
      await t.db
        .update(communityPhotos)
        .set({ status: "removed" })
        .where(eq(communityPhotos.id, photoIds[0]!));
      expect((await me.contributions.me()).count.photo).toBe(9);
      expect(await earnedBadges(me)).toEqual(["photographer"]);
    });
  });

  describe("Penjaga Kabar", () => {
    it("diraih pada Perubahan Terverifikasi ke-5; menunggu dan Ditolak tidak dihitung", async () => {
      const place = await newPlace();
      const wednesday = await seedLecture(t.db, {
        placeId: place.id,
        pattern: { kind: "weekly", days: ["wednesday"] },
      });
      const thursday = await seedLecture(t.db, {
        placeId: place.id,
        pattern: { kind: "weekly", days: ["thursday"] },
      });
      // Syarat mencatat Perubahan: punya satu Usulan Terverifikasi.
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

      expect((await me.contributions.me()).count.exception).toBe(4);
      expect(await earnedBadges(me)).toEqual(["first_step"]);

      await approve("exception", wednesdayIds[4]!);

      expect((await me.contributions.me()).count.exception).toBe(5);
      expect(await earnedBadges(me)).toEqual(["first_step", "news_keeper"]);
    });
  });

  it("Usulan Edit Terverifikasi ikut dihitung sebagai kontribusi", async () => {
    const place = await newPlace();
    const lecture = await seedLecture(t.db, { placeId: place.id, title: "Kajian Lama" });
    const me = t.user();
    const edit = await me.editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Kajian Baru",
    });
    if (edit.result !== "created") throw new Error("sudah ada");
    expect((await me.contributions.me()).count.editProposal).toBe(0);

    await approve("edit_proposal", edit.editProposal.id);

    expect((await me.contributions.me()).count.editProposal).toBe(1);
  });

  describe("profil publik", () => {
    it("menampilkan Lencana yang sudah diraih, urut tampil", async () => {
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

import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedPlace } from "./support/tanam.ts";

type Client = RouterClient<AppRouter>;

// Jam test default: Selasa 2026-12-15 19:00 WIB.

async function proposeLecture(
  proposer: Client,
  placeId: string,
  title = "Tafsir Juz 'Amma",
  speakers: Parameters<Client["lecture"]["propose"]>[0]["speakers"] = [],
) {
  const result = await proposer.lecture.propose({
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

describe("panel Admin", () => {
  const t = useSeam1();

  /** Pengusul dengan tiga Usulan Kajian yang ditolak Admin (jadi Ditahan) dan satu sisa. */
  async function onHoldAccount(displayName = "Spammer") {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const client = t.user({ displayName });
    const remaining = await proposeLecture(client, place.id, "Kajian Sisa");
    const admin = t.admin();
    for (const title of ["Spam 1", "Spam 2", "Spam 3"]) {
      t.clock.advance(60_000);
      const id = await proposeLecture(client, place.id, title);
      await admin.admin.queue.decide({ kind: "lecture", id, decision: "reject" });
    }
    const { id } = (await client.profile.me())!;
    return { id, client, place, remaining, admin };
  }

  const titleAt = async (placeId: string) =>
    (await t.anonymous().place.detail({ id: placeId })).lectures.map((k) => k.title);

  const detailTitle = async (placeId: string) =>
    (await t.anonymous().place.detail({ id: placeId })).lectures;

  describe("akses", () => {
    it("hanya Admin yang bisa memanggil prosedur Admin", async () => {
      const id = "00000000-0000-4000-8000-000000000000";
      const call = (k: Client) => [
        () => k.admin.queue.summary(),
        () => k.admin.queue.list({ kind: "lecture" }),
        () => k.admin.queue.decide({ kind: "lecture", id, decision: "approve" }),
        () => k.admin.lecture.discontinue({ id }),
        () => k.admin.onHold.list(),
        () => k.admin.onHold.restore({ userId: "x" }),
        () => k.admin.onHold.uphold({ userId: "x" }),
      ];
      const anonymous = t.anonymous();
      const user = t.user();
      for (const p of call(anonymous)) {
        await expect(p()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      }
      for (const p of call(user)) {
        await expect(p()).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
      await expect(t.admin().admin.queue.summary()).resolves.toBeDefined();
    });
  });

  describe("queue", () => {
    it("menampilkan Usulan Kajian dengan konteks, skor Konfirmasi dan pengusul", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const proposer = t.user({ displayName: "Fulan" });
      const lectureId = await proposeLecture(proposer, place.id, "Tafsir Juz 'Amma", [
        { new: { name: "Abdul Somad", honorific: "Ustadz" } },
      ]);
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "incorrect" });
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      const me = (await proposer.profile.me())!;

      const [item, ...other] = await t.admin().admin.queue.list({ kind: "lecture" });

      expect(other).toEqual([]);
      expect(item).toEqual({
        id: lectureId,
        title: "Tafsir Juz 'Amma",
        subtitle: "Masjid Al Ikhlas",
        details: [
          { label: "Jadwal", value: "Setiap Rabu · 19:30 WIB" },
          { label: "Pemateri", value: "Ust. Abdul Somad (baru)" },
          { label: "Audiens", value: "Umum" },
        ],
        link: { label: "Lihat Kajian", href: `/kajian/${lectureId}` },
        proposer: { id: me.id, displayName: "Fulan", verified: 0, rejected: 0 },
        confirmation: { correct: 2, incorrect: 1 },
        createdAt: "2026-12-15T12:00:00.000Z",
      });
    });

    it("ringkasan memuat setiap jenis beserta jumlah Usulan yang menunggu", async () => {
      const place = await seedPlace(t.db);
      const a = t.user();
      const b = t.user();
      await proposeLecture(a, place.id, "Kajian A", [
        { new: { name: "Abdul Somad", honorific: "Ustadz" } },
      ]);
      await proposeLecture(b, place.id, "Kajian B");

      expect(await t.admin().admin.queue.summary()).toEqual([
        { kind: "lecture", label: "Kajian", count: 2 },
        { kind: "place", label: "Tempat", count: 0 },
        { kind: "speaker", label: "Pemateri", count: 1 },
        { kind: "exception", label: "Perubahan", count: 0 },
        { kind: "edit_proposal", label: "Usulan Edit", count: 0 },
      ]);
    });
  });

  describe("setujui dan tolak", () => {
    it("Admin menyetujui Usulan Kajian: Terverifikasi, Pemateri barunya ikut", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const lectureId = await proposeLecture(proposer, place.id, "Kajian Fiqih", [
        { new: { name: "Abdul Somad", honorific: "Ustadz" } },
      ]);
      const admin = t.admin();

      expect(
        await admin.admin.queue.decide({ kind: "lecture", id: lectureId, decision: "approve" }),
      ).toEqual({ status: "verified" });

      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(detail.lectures.map((k) => k.status)).toEqual(["verified"]);
      expect(detail.speakers.map((p) => p.status)).toEqual(["verified"]);
      expect(await admin.admin.queue.summary()).toEqual([
        { kind: "lecture", label: "Kajian", count: 0 },
        { kind: "place", label: "Tempat", count: 0 },
        { kind: "speaker", label: "Pemateri", count: 0 },
        { kind: "exception", label: "Perubahan", count: 0 },
        { kind: "edit_proposal", label: "Usulan Edit", count: 0 },
      ]);
      // Sudah diputuskan: tidak bisa diputuskan lagi.
      await expect(
        admin.admin.queue.decide({ kind: "lecture", id: lectureId, decision: "reject" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("Admin menolak Usulan Kajian: hilang dari publik dan dihitung untuk Ditahan", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      await proposeLecture(proposer, place.id, "Kajian Sisa");
      const rejected = [
        await proposeLecture(proposer, place.id, "Kajian 1"),
        await proposeLecture(proposer, place.id, "Kajian 2"),
        await proposeLecture(proposer, place.id, "Kajian 3"),
      ];
      const admin = t.admin();
      const title = async () =>
        (await t.anonymous().place.detail({ id: place.id })).lectures
          .map((k) => k.title)
          .toSorted();

      await admin.admin.queue.decide({ kind: "lecture", id: rejected[0]!, decision: "reject" });
      expect(await title()).toEqual(["Kajian 2", "Kajian 3", "Kajian Sisa"]);
      const [item] = await admin.admin.queue.list({ kind: "lecture" });
      expect(item!.proposer).toMatchObject({ rejected: 1, verified: 0 });

      await admin.admin.queue.decide({ kind: "lecture", id: rejected[1]!, decision: "reject" });
      await admin.admin.queue.decide({ kind: "lecture", id: rejected[2]!, decision: "reject" });
      // Tiga Ditolak: akun Ditahan, Usulan sisanya ikut tersembunyi.
      expect(await title()).toEqual([]);
      expect((await admin.admin.queue.list({ kind: "lecture" })).map((i) => i.id)).toEqual([]);
    });

    it("antrean Pemateri menampilkan Kajian-nya dan bisa disetujui", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const proposer = t.user();
      await proposeLecture(proposer, place.id, "Kajian Fiqih", [
        { new: { name: "Abdul Somad", honorific: "Ustadz", alias: ["UAS"] } },
      ]);
      const admin = t.admin();

      const [item] = await admin.admin.queue.list({ kind: "speaker" });
      expect(item).toMatchObject({
        title: "Ustadz Abdul Somad",
        details: [
          { label: "Gender", value: "Pria" },
          { label: "Alias", value: "UAS" },
          { label: "Kajian", value: "Kajian Fiqih · Masjid Al Ikhlas" },
        ],
        link: { label: "Lihat profil", href: `/pemateri/${item!.id}` },
        confirmation: null,
      });

      await admin.admin.queue.decide({ kind: "speaker", id: item!.id, decision: "approve" });
      expect(await t.anonymous().speaker.profile({ id: item!.id })).toMatchObject({
        status: "verified",
      });
      expect(await admin.admin.queue.list({ kind: "speaker" })).toEqual([]);
    });

    it("Pemateri yang ditolak Admin hilang dari publik", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const lectureId = await proposeLecture(proposer, place.id, "Kajian Fiqih", [
        { new: { name: "Abdul Somad", honorific: "Ustadz" } },
      ]);
      const admin = t.admin();
      const [item] = await admin.admin.queue.list({ kind: "speaker" });

      await admin.admin.queue.decide({ kind: "speaker", id: item!.id, decision: "reject" });

      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(detail.speakers).toEqual([]);
      expect(detail.lectures.map((k) => [k.id, k.speakers])).toEqual([[lectureId, []]]);
      await expect(t.anonymous().speaker.profile({ id: item!.id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await t.anonymous().speaker.search({ q: "Abdul Somad" })).toEqual([]);
      expect((await t.anonymous().search.combined({ q: "Abdul Somad" })).speakers).toEqual([]);
      // Kajian yang disetujui kemudian tidak menghidupkannya lagi.
      await admin.admin.queue.decide({ kind: "lecture", id: lectureId, decision: "approve" });
      expect((await t.anonymous().place.detail({ id: place.id })).speakers).toEqual([]);
    });

    it("Usulan yang tidak ada: NOT_FOUND", async () => {
      await expect(
        t.admin().admin.queue.decide({
          kind: "lecture",
          id: "00000000-0000-4000-8000-000000000000",
          decision: "approve",
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });

  describe("Berhenti", () => {
    const WEDNESDAY = "2026-12-16";
    const NEAR = { kind: "coordinates", lat: -6.17, lng: 106.83 } as const;
    const BOUNDS = { west: 106.8, south: -6.2, east: 106.85, north: -6.15 };

    it("Kajian yang ditetapkan Berhenti hilang dari peta dan daftar", async () => {
      const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
      const lecture = await seedLecture(t.db, {
        placeId: place.id,
        title: "Kajian Tafsir",
        pattern: { kind: "weekly", days: ["wednesday"] },
      });
      const anonymous = t.anonymous();
      expect((await anonymous.place.detail({ id: place.id })).lectures).toHaveLength(1);

      expect(await t.admin().admin.lecture.discontinue({ id: lecture.id })).toEqual({
        status: "discontinued",
      });

      expect((await anonymous.place.detail({ id: place.id })).lectures).toEqual([]);
      expect((await anonymous.map.place({ bounds: BOUNDS, zoom: 15 })).places).toMatchObject([
        { name: "Masjid Al Ikhlas", hasLecture: false },
      ]);
      expect(
        (await anonymous.occurrence.nearby({ from: NEAR, date: WEDNESDAY })).occurrences,
      ).toEqual([]);
      expect((await anonymous.search.combined({ q: "Kajian Tafsir" })).lectures).toEqual([]);
      await expect(anonymous.share.lecture({ id: lecture.id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("Usulan Kajian juga bisa ditetapkan Berhenti dan keluar dari antrean", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const lectureId = await proposeLecture(proposer, place.id);
      const admin = t.admin();

      await admin.admin.lecture.discontinue({ id: lectureId });

      expect(await admin.admin.queue.list({ kind: "lecture" })).toEqual([]);
    });

    it("Kajian yang tidak tampil (Ditolak, sudah Berhenti, tidak ada): NOT_FOUND", async () => {
      const place = await seedPlace(t.db);
      const rejected = await seedLecture(t.db, { placeId: place.id, status: "rejected" });
      const discontinue = await seedLecture(t.db, { placeId: place.id, status: "discontinued" });
      const admin = t.admin();
      for (const id of [rejected.id, discontinue.id, "00000000-0000-4000-8000-000000000000"]) {
        await expect(admin.admin.lecture.discontinue({ id })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }
    });
  });

  describe("akun Ditahan", () => {
    it("daftar akun Ditahan memuat riwayat Usulannya", async () => {
      const { id, admin } = await onHoldAccount();

      expect(await admin.admin.onHold.list()).toEqual([
        {
          id,
          displayName: "Spammer",
          upheld: false,
          proposal: { pending: 1, verified: 0, rejected: 3 },
          removedPhotos: 0,
          recentProposals: [
            { kind: "lecture", title: "Spam 3", status: "rejected" },
            { kind: "lecture", title: "Spam 2", status: "rejected" },
            { kind: "lecture", title: "Spam 1", status: "rejected" },
            { kind: "lecture", title: "Kajian Sisa", status: "proposed" },
          ],
        },
      ]);
    });

    it("memulihkan akun membuat isiannya tampil kembali", async () => {
      const { id, place, admin } = await onHoldAccount();
      expect(await titleAt(place.id)).toEqual([]);

      await admin.admin.onHold.restore({ userId: id });

      expect(await titleAt(place.id)).toEqual(["Kajian Sisa"]);
      expect(await admin.admin.onHold.list()).toEqual([]);
      const [item] = await admin.admin.queue.list({ kind: "lecture" });
      expect(item).toMatchObject({ title: "Kajian Sisa", proposer: { rejected: 3 } });
    });

    it("Ditolak dari sebelum dipulihkan tidak dihitung lagi untuk Ditahan", async () => {
      const { id, client, place, remaining, admin } = await onHoldAccount();
      await admin.admin.onHold.restore({ userId: id });

      await admin.admin.queue.decide({ kind: "lecture", id: remaining, decision: "reject" });
      await proposeLecture(client, place.id, "Kajian Baru");
      expect(await titleAt(place.id)).toEqual(["Kajian Baru"]);

      // Dua Ditolak lagi setelah dipulihkan: genap tiga, Ditahan lagi.
      const again = await proposeLecture(client, place.id, "Spam 4");
      await admin.admin.queue.decide({ kind: "lecture", id: again, decision: "reject" });
      expect(await titleAt(place.id)).toEqual(["Kajian Baru"]);
      const last = await proposeLecture(client, place.id, "Spam 5");
      await admin.admin.queue.decide({ kind: "lecture", id: last, decision: "reject" });
      expect(await titleAt(place.id)).toEqual([]);
      expect((await admin.admin.onHold.list()).map((a) => a.id)).toEqual([id]);
    });

    it("Konfirmasi akun yang dipulihkan dihitung lagi", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const lectureId = await proposeLecture(proposer, place.id);
      const voter = t.user({ onHold: true });
      await voter.confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      await t.user().confirmation.give({ kind: "lecture", id: lectureId, value: "correct" });
      expect((await detailTitle(place.id))[0]).toMatchObject({ status: "proposed" });

      const { id } = (await voter.profile.me())!;
      await t.admin().admin.onHold.restore({ userId: id });

      expect((await detailTitle(place.id))[0]).toMatchObject({ status: "verified" });
    });

    it("mempertahankan status Ditahan menandai akun sudah ditinjau", async () => {
      const { id, place, admin } = await onHoldAccount();
      await onHoldAccount("Spammer Kedua");

      await admin.admin.onHold.uphold({ userId: id });

      expect(await titleAt(place.id)).toEqual([]);
      expect((await admin.admin.onHold.list()).map((a) => [a.displayName, a.upheld])).toEqual([
        ["Spammer Kedua", false],
        ["Spammer", true],
      ]);
    });

    it("akun yang tidak Ditahan atau tidak ada: NOT_FOUND", async () => {
      const regular = t.user();
      const { id } = (await regular.profile.me())!;
      const admin = t.admin();
      for (const userId of [id, "tidak-ada"]) {
        await expect(admin.admin.onHold.restore({ userId })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
        await expect(admin.admin.onHold.uphold({ userId })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }
    });
  });
});

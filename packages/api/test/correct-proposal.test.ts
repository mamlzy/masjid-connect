import type { RouterClient } from "@orpc/server";
import { users } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedPlace, seedSpeaker } from "./support/seed.ts";

type Client = RouterClient<AppRouter>;
type LectureInput = Omit<Parameters<Client["lecture"]["propose"]>[0], "placeId">;

// Default test clock: Tuesday 2026-12-15 19:00 WIB.
const LECTURE = {
  title: "Kajian Tafsir",
  pattern: { kind: "weekly", days: ["wednesday"] },
  timing: { kind: "fixed", time: "19:30" },
  speakers: [],
  topic: "Juz 30",
  audience: "general",
  livestreamUrl: "https://youtube.com/@lama",
  notes: "Di lantai 2",
} satisfies LectureInput;

const ALREADY_VERIFIED =
  "Data ini sudah Terverifikasi, jadi perbaikannya perlu dikirim lewat Usulan Edit";

const PLACE = {
  kind: "building",
  name: "Aula Serbaguna Cempaka",
  landmark: "Belakang pos ronda",
  location: { lat: -6.1702, lng: 106.8313 },
} satisfies Parameters<Client["place"]["propose"]>[0];
const MAKASSAR = { lat: -5.1477, lng: 119.4327 };

const newSpeaker = (name: string) => ({ new: { name, honorific: "Ustadz" } });

async function proposeLecture(client: Client, placeId: string, input: Partial<LectureInput> = {}) {
  const result = await client.lecture.propose({
    ...LECTURE,
    placeId,
    notDuplicate: true,
    ...input,
  });
  if (result.result !== "created") throw new Error("duplicate");
  return result.lecture.id;
}

async function proposePlace(client: Client, input: Partial<typeof PLACE> = {}) {
  const result = await client.place.propose({ ...PLACE, notDuplicate: true, ...input });
  if (result.result !== "created") throw new Error("duplicate");
  return result.place.id;
}

describe("correcting an own Proposal", () => {
  const t = useSeam1();

  const placePage = (id: string) => t.anonymous().place.detail({ id });
  const lecturePage = async (id: string) => (await t.anonymous().share.lecture({ id })).lecture;
  const counts = async (kind: "lecture" | "place", id: string) => {
    const [summary] = await t.anonymous().confirmation.view({ kind, ids: [id] });
    return { correct: summary!.correct, incorrect: summary!.incorrect };
  };

  const speakerNames = async (q: string) =>
    (await t.anonymous().speaker.search({ q })).map((speaker) => speaker.name);
  const speakerId = async (name: string) =>
    (await t.anonymous().speaker.search({ q: name }))[0]!.id;

  describe("a page opened before the correction", () => {
    const CHANGED = "Data ini baru saja diperbaiki pengusulnya. Periksa lagi, lalu konfirmasi.";

    it("cannot confirm the corrected Lecture, only a page that shows it can", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, { title: "Asli" });
      const seen = await lecturePage(id);
      await proposer.lecture.updateProposed({ ...LECTURE, id, title: "Diganti" });

      for (const user of [t.user(), t.user(), t.user()]) {
        await expect(
          user.confirmation.give({
            kind: "lecture",
            id,
            value: "correct",
            revision: seen.revision,
          }),
        ).rejects.toMatchObject({
          code: "CONFLICT",
          message: CHANGED,
          data: { contentChanged: true },
        });
      }

      const now = await lecturePage(id);
      expect(now).toMatchObject({ title: "Diganti", status: "proposed" });
      expect(await counts("lecture", id)).toEqual({ correct: 0, incorrect: 0 });
      expect(
        await t
          .user()
          .confirmation.give({ kind: "lecture", id, value: "correct", revision: now.revision }),
      ).toMatchObject({ correct: 1 });
    });

    it("cannot confirm the corrected Place", async () => {
      const proposer = t.user();
      const id = await proposePlace(proposer);
      const seen = await placePage(id);
      await proposer.place.updateProposed({ ...PLACE, id, name: "Aula Melati" });

      const give = (revision: number) =>
        t.user().confirmation.give({ kind: "place", id, value: "incorrect", revision });
      await expect(give(seen.revision)).rejects.toMatchObject({
        code: "CONFLICT",
        message: CHANGED,
      });
      expect(await give((await placePage(id)).revision)).toMatchObject({ incorrect: 1 });
    });

    it("cannot approve or reject it in the Admin queue", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const admin = t.admin();
      const lecture = await proposeLecture(proposer, place.id);
      const building = await proposePlace(proposer);
      const queued = async (kind: "lecture" | "place") =>
        (await admin.admin.queue.list({ kind }))[0]!;
      const seen = { lecture: await queued("lecture"), place: await queued("place") };
      await proposer.lecture.updateProposed({ ...LECTURE, id: lecture, title: "Diganti" });
      await proposer.place.updateProposed({ ...PLACE, id: building, name: "Aula Melati" });

      for (const kind of ["lecture", "place"] as const) {
        for (const decision of ["approve", "reject"] as const) {
          const { id, revision } = seen[kind];
          await expect(
            admin.admin.queue.decide({ kind, id, decision, revision }),
          ).rejects.toMatchObject({
            code: "CONFLICT",
            message: "Usulan ini baru saja diperbaiki pengusulnya. Periksa lagi, lalu putuskan.",
            data: { contentChanged: true },
          });
        }
        const { id, revision } = await queued(kind);
        expect(await admin.admin.queue.decide({ kind, id, decision: "approve", revision })).toEqual(
          { status: "verified" },
        );
      }
    });

    it("reloads the similar Lectures without the Lecture being corrected", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const own = await proposeLecture(proposer, place.id);
      const other = await proposeLecture(proposer, place.id, { title: "Kajian Lain" });
      const { pattern, timing } = LECTURE;

      const similar = await proposer.lecture.checkDuplicates({
        placeId: place.id,
        pattern,
        timing,
        exceptId: own,
      });

      expect(similar.map((lecture) => lecture.id)).toEqual([other]);
    });

    it("cannot confirm from the list of similar Lectures or Places", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const lecture = await proposeLecture(proposer, place.id);
      const building = await proposePlace(proposer);
      const { pattern, timing } = LECTURE;
      const similar = async () => {
        const user = t.user();
        const [likeLecture] = await user.lecture.checkDuplicates({
          placeId: place.id,
          pattern,
          timing,
        });
        const [likePlace] = await user.place.checkDuplicates(PLACE);
        return { lecture: likeLecture!, place: likePlace! };
      };
      const seen = await similar();
      await proposer.lecture.updateProposed({ ...LECTURE, id: lecture, notes: "Di aula" });
      await proposer.place.updateProposed({ ...PLACE, id: building, landmark: "Samping pasar" });

      const now = await similar();
      for (const kind of ["lecture", "place"] as const) {
        const give = ({ id, revision }: { id: string; revision: number }) =>
          t.user().confirmation.give({ kind, id, value: "correct", revision });
        await expect(give(seen[kind])).rejects.toMatchObject({ code: "CONFLICT" });
        expect(await give(now[kind])).toMatchObject({ correct: 1 });
      }
    });
  });

  describe("lecture.updateProposed", () => {
    it("changes every field right away, and Confirmations start again from zero", async () => {
      const place = await seedPlace(t.db);
      const speaker = await seedSpeaker(t.db, { name: "Hasan Basri", status: "verified" });
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id);
      const untouched = await proposeLecture(proposer, place.id, { title: "Kajian Lain" });
      const confirmer = t.user();
      const secondConfirmer = t.user();
      await confirmer.confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });
      await secondConfirmer.confirmation.give({
        kind: "lecture",
        id,
        value: "incorrect",
        revision: 0,
      });
      await confirmer.confirmation.give({
        kind: "lecture",
        id: untouched,
        value: "correct",
        revision: 0,
      });

      const result = await proposer.lecture.updateProposed({
        id,
        title: "Kajian Hadits",
        pattern: { kind: "one_off", date: "2026-12-19" },
        timing: { kind: "after_prayer", prayer: "maghrib" },
        speakers: [{ id: speaker.id }],
        topic: "Arbain Nawawi",
        audience: "women",
        livestreamUrl: "https://youtube.com/@baru",
        notes: "Di aula",
      });

      expect(result).toEqual({ result: "updated", lecture: { id } });
      expect(await lecturePage(id)).toMatchObject({
        id,
        kind: "one_off",
        title: "Kajian Hadits",
        status: "proposed",
        pattern: { kind: "one_off", date: "2026-12-19" },
        timing: { kind: "after_prayer", prayer: "maghrib" },
        speakers: [expect.objectContaining({ name: "Hasan Basri" })],
        topic: "Arbain Nawawi",
        audience: "women",
        livestreamUrl: "https://youtube.com/@baru",
        notes: "Di aula",
      });
      expect(await counts("lecture", id)).toEqual({ correct: 0, incorrect: 0 });
      expect(await counts("lecture", untouched)).toEqual({ correct: 1, incorrect: 0 });
      // The same Users can confirm the corrected data.
      expect(
        await confirmer.confirmation.give({ kind: "lecture", id, value: "correct", revision: 1 }),
      ).toMatchObject({ status: "proposed", correct: 1, incorrect: 0 });
    });

    it("empty optional fields are cleared", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, { audience: "men" });

      const { title, pattern, timing } = LECTURE;
      await proposer.lecture.updateProposed({ id, title, pattern, timing, speakers: [] });

      expect(await lecturePage(id)).toMatchObject({
        topic: null,
        audience: "general",
        livestreamUrl: null,
        notes: null,
      });
    });

    it("only its proposer can correct it, not even an Admin", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id);
      const correction = { ...LECTURE, id, title: "Judul Orang Lain" };

      await expect(t.anonymous().lecture.updateProposed(correction)).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
      for (const other of [t.user(), t.admin()]) {
        await expect(other.lecture.updateProposed(correction)).rejects.toMatchObject({
          code: "FORBIDDEN",
          message: "Ini bukan Usulanmu",
        });
      }
      expect((await lecturePage(id)).title).toBe("Kajian Tafsir");
    });

    it("Verified, Rejected, withdrawn and missing Lectures cannot be corrected", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const [verified, rejected, withdrawn] = [
        await proposeLecture(proposer, place.id),
        await proposeLecture(proposer, place.id),
        await proposeLecture(proposer, place.id),
      ];
      await t
        .admin()
        .admin.queue.decide({ kind: "lecture", id: verified, decision: "approve", revision: 0 });
      await t
        .admin()
        .admin.queue.decide({ kind: "lecture", id: rejected, decision: "reject", revision: 0 });
      await proposer.proposal.withdraw({ kind: "lecture", id: withdrawn });

      await expect(
        proposer.lecture.updateProposed({ ...LECTURE, id: verified, title: "Baru" }),
      ).rejects.toMatchObject({ code: "CONFLICT", message: ALREADY_VERIFIED });
      expect((await lecturePage(verified)).title).toBe("Kajian Tafsir");
      for (const id of [rejected, withdrawn, crypto.randomUUID()]) {
        await expect(
          proposer.lecture.updateProposed({ ...LECTURE, id, title: "Baru" }),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
          message: "Usulan tidak ditemukan atau sudah tidak ditampilkan",
        });
      }
    });

    it("a submit without any change is refused and keeps the Confirmations", async () => {
      const place = await seedPlace(t.db);
      const speaker = await seedSpeaker(t.db, { name: "Hasan Basri" });
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, { speakers: [{ id: speaker.id }] });
      const confirmer = t.user();
      await confirmer.confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });

      await expect(
        proposer.lecture.updateProposed({ ...LECTURE, id, speakers: [{ id: speaker.id }] }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Tidak ada yang berubah dari data sekarang",
      });
      expect(await counts("lecture", id)).toEqual({ correct: 1, incorrect: 0 });
    });

    it("another order of days is not a change, another order of Speakers is", async () => {
      const place = await seedPlace(t.db);
      const [first, second] = [
        await seedSpeaker(t.db, { name: "Hasan Basri" }),
        await seedSpeaker(t.db, { name: "Budi Santoso" }),
      ];
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, {
        pattern: { kind: "weekly", days: ["monday", "wednesday"] },
        speakers: [{ id: first.id }, { id: second.id }],
      });
      const pattern = { kind: "weekly" as const, days: ["wednesday" as const, "monday" as const] };

      await expect(
        proposer.lecture.updateProposed({
          ...LECTURE,
          id,
          pattern,
          speakers: [{ id: first.id }, { id: second.id }],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });

      await proposer.lecture.updateProposed({
        ...LECTURE,
        id,
        pattern,
        speakers: [{ id: second.id }, { id: first.id }],
      });
      expect((await lecturePage(id)).speakers.map((speaker) => speaker.name)).toEqual([
        "Budi Santoso",
        "Hasan Basri",
      ]);
    });

    it("a Speaker hidden because their proposer is On Hold stays on the Lecture", async () => {
      const place = await seedPlace(t.db);
      const other = t.user({ id: "other-user" });
      await other.profile.me();
      const [hidden, shown] = [
        await seedSpeaker(t.db, { name: "Hasan Basri", proposerId: "other-user" }),
        await seedSpeaker(t.db, { name: "Budi Santoso" }),
      ];
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, {
        speakers: [{ id: hidden.id }, { id: shown.id }],
      });
      await t.db.update(users).set({ onHold: true }).where(eq(users.id, "other-user"));
      // The form only shows the visible Speaker, so that is all it sends.
      const speakers = [{ id: shown.id }];

      await expect(
        proposer.lecture.updateProposed({ ...LECTURE, id, speakers }),
      ).rejects.toMatchObject({ message: "Tidak ada yang berubah dari data sekarang" });
      await proposer.lecture.updateProposed({ ...LECTURE, id, title: "Judul Baru", speakers });
      expect((await lecturePage(id)).speakers.map((speaker) => speaker.name)).toEqual([
        "Budi Santoso",
      ]);

      await t.admin().admin.onHold.restore({ userId: "other-user" });
      expect((await lecturePage(id)).speakers.map((speaker) => speaker.name)).toEqual([
        "Hasan Basri",
        "Budi Santoso",
      ]);
    });

    it("validates like a new Lecture, and a refused correction keeps everything", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id);
      const confirmer = t.user();
      await confirmer.confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });

      for (const [wrong, message] of [
        [{ pattern: { kind: "one_off", date: "2026-12-14" } }, "Tanggal sudah lewat"],
        [{ speakers: [{ new: { name: "Fulan" } }] }, "Pilih gender untuk Fulan"],
        [{ speakers: [{ id: crypto.randomUUID() }] }, "Pemateri tidak ditemukan"],
      ] satisfies [Partial<LectureInput>, string][]) {
        await expect(
          proposer.lecture.updateProposed({ ...LECTURE, id, title: "Baru", ...wrong }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST", message });
      }
      for (const wrong of [
        { title: "  " },
        { pattern: { kind: "weekly", days: [] } },
        { livestreamUrl: "bukan-url" },
        { notes: "x".repeat(501) },
      ] satisfies Partial<LectureInput>[]) {
        await expect(
          proposer.lecture.updateProposed({ ...LECTURE, id, ...wrong }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      }
      expect((await lecturePage(id)).title).toBe("Kajian Tafsir");
      expect(await counts("lecture", id)).toEqual({ correct: 1, incorrect: 0 });
    });

    it("offers similar Lectures but never itself, and saves nothing until confirmed", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const other = t.user();
      const id = await proposeLecture(proposer, place.id);
      const fridayId = await proposeLecture(other, place.id, {
        title: "Kajian Jumat",
        pattern: { kind: "weekly", days: ["friday"] },
      });
      const confirmer = t.user();
      await confirmer.confirmation.give({ kind: "lecture", id, value: "correct", revision: 0 });

      const friday = {
        ...LECTURE,
        id,
        pattern: { kind: "weekly" as const, days: ["friday" as const] },
        speakers: [newSpeaker("Fulan")],
      };
      expect(await proposer.lecture.updateProposed(friday)).toEqual({
        result: "duplicate",
        duplicates: [expect.objectContaining({ id: fridayId, title: "Kajian Jumat" })],
      });
      expect((await lecturePage(id)).pattern).toEqual(LECTURE.pattern);
      expect(await counts("lecture", id)).toEqual({ correct: 1, incorrect: 0 });
      expect(await speakerNames("Fulan")).toEqual([]);

      expect(
        (await proposer.lecture.updateProposed({ ...friday, notDuplicate: true })).result,
      ).toBe("updated");
      expect((await lecturePage(id)).pattern).toEqual(friday.pattern);
      // Still on its own day and time: only its own old data is similar.
      await other.proposal.withdraw({ kind: "lecture", id: fridayId });
      expect(
        (await proposer.lecture.updateProposed({ ...friday, speakers: [], title: "Baru" })).result,
      ).toBe("updated");
    });

    it("uses no daily quota, except for each new Speaker", async () => {
      const place = await seedPlace(t.db);
      // A new account: 5 per day.
      const proposer = t.user({ createdAt: t.clock.now() });
      const id = await proposeLecture(proposer, place.id);
      for (let i = 0; i < 3; i++) await proposeLecture(proposer, place.id);
      expect(await proposer.proposal.quota()).toMatchObject({ used: 4, remaining: 1 });

      await proposer.lecture.updateProposed({ ...LECTURE, id, title: "Baru", notDuplicate: true });
      expect(await proposer.proposal.quota()).toMatchObject({ used: 4 });

      const speakers = [newSpeaker("Fulan"), newSpeaker("Hasan")];
      await expect(
        proposer.lecture.updateProposed({ ...LECTURE, id, speakers, notDuplicate: true }),
      ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
      await proposer.lecture.updateProposed({
        ...LECTURE,
        id,
        speakers: speakers.slice(0, 1),
        notDuplicate: true,
      });
      expect(await proposer.proposal.quota()).toMatchObject({ used: 5, remaining: 0 });

      // With no quota left, the data can still be corrected.
      await proposer.lecture.updateProposed({ ...LECTURE, id, title: "Lagi", notDuplicate: true });
      expect((await lecturePage(id)).title).toBe("Lagi");
    });

    it("a new Speaker it leaves unused is withdrawn, one still in use stays", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user();
      const id = await proposeLecture(proposer, place.id, {
        speakers: [newSpeaker("Fulan"), newSpeaker("Hasan"), newSpeaker("Budi")],
      });
      const other = t.user();
      const [hasan, budi] = [await speakerId("Hasan"), await speakerId("Budi")];
      await proposeLecture(other, place.id, { speakers: [{ id: hasan }] });

      await proposer.lecture.updateProposed({
        ...LECTURE,
        id,
        speakers: [{ id: budi }, newSpeaker("Umar")],
        notDuplicate: true,
      });

      expect((await lecturePage(id)).speakers.map((speaker) => speaker.name)).toEqual([
        "Budi",
        "Umar",
      ]);
      expect(await speakerNames("Fulan")).toEqual([]);
      expect(await speakerNames("Hasan")).toEqual(["Hasan"]);
      expect(await speakerNames("Umar")).toEqual(["Umar"]);
    });
  });

  describe("a proposer who became an Admin since", () => {
    it("adds a new Speaker as Proposed, who is Verified together with the Lecture", async () => {
      const place = await seedPlace(t.db);
      const proposer = t.user({ id: "promoted" });
      const id = await proposeLecture(proposer, place.id);
      const admin = t.admin({ id: "promoted" });

      await admin.lecture.updateProposed({ ...LECTURE, id, speakers: [newSpeaker("Fulan")] });

      expect(await lecturePage(id)).toMatchObject({
        status: "proposed",
        speakers: [{ name: "Fulan", status: "proposed" }],
      });

      await admin.admin.queue.decide({ kind: "lecture", id, decision: "approve", revision: 1 });

      expect(await lecturePage(id)).toMatchObject({
        status: "verified",
        speakers: [{ name: "Fulan", status: "verified" }],
      });
    });
  });

  describe("place.updateProposed", () => {
    it("changes name, kind, landmark and position; the time zone and Confirmations follow", async () => {
      const proposer = t.user();
      const id = await proposePlace(proposer);
      const confirmer = t.user();
      await confirmer.confirmation.give({ kind: "place", id, value: "incorrect", revision: 0 });
      expect((await placePage(id)).timeZone).toBe("WIB");

      const result = await proposer.place.updateProposed({
        id,
        kind: "musalla",
        name: "Musholla Nurul Huda",
        landmark: "Samping pasar",
        location: MAKASSAR,
      });

      expect(result).toEqual({ result: "updated", place: { id } });
      const page = await placePage(id);
      expect(page).toMatchObject({
        kind: "musalla",
        name: "Musholla Nurul Huda",
        address: "Samping pasar",
        timeZone: "WITA",
        status: "proposed",
      });
      expect(page.location.lat).toBeCloseTo(MAKASSAR.lat, 6);
      expect(page.location.lng).toBeCloseTo(MAKASSAR.lng, 6);
      expect(await counts("place", id)).toEqual({ correct: 0, incorrect: 0 });

      const { landmark: _, ...withoutLandmark } = { ...PLACE, id };
      await proposer.place.updateProposed(withoutLandmark);
      expect((await placePage(id)).address).toBeNull();
    });

    it("only its proposer can correct it, not even an Admin", async () => {
      const proposer = t.user();
      const id = await proposePlace(proposer);
      const correction = { ...PLACE, id, name: "Nama Orang Lain" };

      await expect(t.anonymous().place.updateProposed(correction)).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
      for (const other of [t.user(), t.admin()]) {
        await expect(other.place.updateProposed(correction)).rejects.toMatchObject({
          code: "FORBIDDEN",
          message: "Ini bukan Usulanmu",
        });
      }
      expect((await placePage(id)).name).toBe(PLACE.name);
    });

    it("Verified and withdrawn Places cannot be corrected", async () => {
      const proposer = t.user();
      const verified = await proposePlace(proposer);
      await t
        .admin()
        .admin.queue.decide({ kind: "place", id: verified, decision: "approve", revision: 0 });
      await expect(
        proposer.place.updateProposed({ ...PLACE, id: verified, name: "Baru" }),
      ).rejects.toMatchObject({ code: "CONFLICT", message: ALREADY_VERIFIED });
      expect((await placePage(verified)).name).toBe(PLACE.name);

      const withdrawn = await proposePlace(proposer);
      await proposer.proposal.withdraw({ kind: "place", id: withdrawn });
      await expect(
        proposer.place.updateProposed({ ...PLACE, id: withdrawn, name: "Baru" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("a submit without any change is refused and keeps the Confirmations", async () => {
      const proposer = t.user();
      const id = await proposePlace(proposer);
      const confirmer = t.user();
      await confirmer.confirmation.give({ kind: "place", id, value: "correct", revision: 0 });
      // The map in the form may give the unmoved pin back with a rounding error.
      const location = { lat: PLACE.location.lat + 1e-9, lng: PLACE.location.lng - 1e-9 };

      await expect(proposer.place.updateProposed({ ...PLACE, id, location })).rejects.toMatchObject(
        {
          code: "BAD_REQUEST",
          message: "Tidak ada yang berubah dari data sekarang",
        },
      );
      expect(await counts("place", id)).toEqual({ correct: 1, incorrect: 0 });
    });

    it("validates like a new Place", async () => {
      const proposer = t.user();
      const id = await proposePlace(proposer);
      await expect(
        proposer.place.updateProposed({ ...PLACE, id, location: { lat: 1.3521, lng: 103.8198 } }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Titik ini di luar wilayah Indonesia",
      });
      await expect(
        proposer.place.updateProposed({ ...PLACE, id, name: "  " }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect((await placePage(id)).name).toBe(PLACE.name);
    });

    it("offers similar Places but never itself, and saves nothing until confirmed", async () => {
      const proposer = t.user();
      const id = await proposePlace(proposer);
      const neighbour = await seedPlace(t.db, {
        name: "Masjid Al Hidayah",
        location: { x: PLACE.location.lng, y: PLACE.location.lat },
      });
      const correction = { ...PLACE, id, name: "Masjid Al-Hidayah" };

      expect(await proposer.place.updateProposed(correction)).toEqual({
        result: "duplicate",
        duplicates: [expect.objectContaining({ id: neighbour.id })],
      });
      expect((await placePage(id)).name).toBe(PLACE.name);
      expect(
        (await proposer.place.updateProposed({ ...correction, notDuplicate: true })).result,
      ).toBe("updated");

      const other = await proposePlace(proposer, { location: MAKASSAR });
      const almostSame = { name: `${PLACE.name} 2`, location: MAKASSAR };
      expect(await proposer.place.checkDuplicates({ ...almostSame, exceptId: other })).toEqual([]);
      expect(
        (await proposer.place.updateProposed({ ...PLACE, ...almostSame, id: other })).result,
      ).toBe("updated");
    });

    it("uses no daily quota", async () => {
      const proposer = t.user();
      const id = await proposePlace(proposer);
      await proposer.place.updateProposed({ ...PLACE, id, name: "Aula Melati" });
      expect(await proposer.proposal.quota()).toMatchObject({ used: 1 });
    });
  });
});

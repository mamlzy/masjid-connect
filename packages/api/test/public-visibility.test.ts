import { readFileSync } from "node:fs";

import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";

type Client = RouterClient<AppRouter>;

// Default test clock: Tuesday 2026-12-15 19:00 WIB. The sample Lectures here are every Wednesday 19:30.
const WEDNESDAY = "2026-12-16";
const NEAR_ISTIQLAL = { kind: "coordinates", lat: -6.17, lng: 106.83 } as const;
const JAKARTA_BOUNDS = { west: 106.8, south: -6.2, east: 106.85, north: -6.15 };

async function proposeLecture(
  client: Client,
  placeId: string,
  title: string,
  speakers: Parameters<Client["lecture"]["propose"]>[0]["speakers"] = [],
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

const myLecturesTitle = async (client: Client) =>
  (await client.myLectures.week({})).days.flatMap((day) =>
    day.groups.flatMap((group) => group.occurrences.map((occurrence) => occurrence.lecture.title)),
  );
/**
 * Every public read path must hide Rejected data and Proposals from On Hold accounts
 * in the same way (see src/visibility.ts).
 */
describe("public visibility", () => {
  const t = useSeam1();

  async function reject(kind: "lecture" | "place" | "exception", id: string) {
    for (let i = 0; i < 3; i++) {
      await t.user().confirmation.give({ kind, id, value: "incorrect", revision: 0 });
    }
  }

  /** A User with a row in the DB, to act as the proposer of seeded data. */
  async function account(onHold = false) {
    const client = t.user({ onHold });
    const { id } = (await client.profile.me())!;
    return { client, id };
  }

  const nearbyTitle = async () =>
    (
      await t.anonymous().occurrence.nearby({ from: NEAR_ISTIQLAL, date: WEDNESDAY })
    ).occurrences.map((occurrence) => occurrence.lecture.title);
  const mapPins = async () =>
    (await t.anonymous().map.places({ bounds: JAKARTA_BOUNDS, zoom: 15 })).places.map((p) => [
      p.name,
      p.hasLecture,
    ]);

  it("a Rejected Lecture disappears from every public result", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const ustadz = await seedSpeaker(t.db, { name: "Abdullah Hakim", status: "verified" });
    const proposer = t.user();
    const lectureId = await proposeLecture(proposer, place.id, "Kajian Riyadhus Shalihin", [
      { id: ustadz.id },
    ]);
    const follower = t.user();
    await follower.follow.add({ kind: "place", id: place.id });

    // Before it is Rejected, the Proposal shows everywhere.
    expect(await nearbyTitle()).toEqual(["Kajian Riyadhus Shalihin"]);
    expect(await myLecturesTitle(follower)).toEqual(["Kajian Riyadhus Shalihin"]);
    expect(await mapPins()).toEqual([["Masjid Al Ikhlas", true]]);

    await reject("lecture", lectureId);

    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures).toEqual([]);
    expect(detail.speakers).toEqual([]);
    expect(await nearbyTitle()).toEqual([]);
    expect(await myLecturesTitle(follower)).toEqual([]);
    expect(await mapPins()).toEqual([["Masjid Al Ikhlas", false]]);
    expect((await t.anonymous().search.combined({ q: "riyadhus shalihin" })).lectures).toEqual([]);
    expect((await t.anonymous().speaker.profile({ id: ustadz.id })).lectures).toEqual([]);
    t.clock.set("2026-12-16T20:00:00+07:00");
    await expect(follower.attendance.record({ lectureId, date: WEDNESDAY })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("a Rejected Proposed Place disappears from the map, detail and search", async () => {
    const proposer = await account();
    const place = await seedPlace(t.db, {
      name: "Aula Serbaguna Cempaka",
      status: "proposed",
      proposerId: proposer.id,
    });
    expect(await mapPins()).toEqual([["Aula Serbaguna Cempaka", false]]);

    await reject("place", place.id);

    expect(await mapPins()).toEqual([]);
    await expect(t.anonymous().place.detail({ id: place.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await t.anonymous().search.combined({ q: "aula cempaka" })).places).toEqual([]);
  });

  it("a Rejected Exception stops affecting the Occurrence", async () => {
    const proposer = await account();
    const place = await seedPlace(t.db);
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "weekly", days: ["wednesday"] },
    });
    const cancelled = await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: WEDNESDAY,
      kind: "cancelled",
      proposerId: proposer.id,
    });
    const wednesdayOccurrence = async () =>
      (await t.anonymous().place.detail({ id: place.id })).lectures[0]!.occurrences[0]!;
    expect((await wednesdayOccurrence()).cancelled).toBe(true);

    await reject("exception", cancelled.id);

    expect(await wednesdayOccurrence()).toMatchObject({ cancelled: false, exceptions: [] });
  });

  it("Proposals and uploads from On Hold accounts are hidden, their Verified data stays", async () => {
    const spam = await account(true);
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const otherPlace = await seedPlace(t.db, {
      name: "Musholla Al Falah",
      location: { x: 106.84, y: -6.18 },
    });
    const hall = await seedPlace(t.db, {
      name: "Aula Spam Cempaka",
      status: "proposed",
      proposerId: spam.id,
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Kajian Tafsir Terverifikasi",
      pattern: { kind: "weekly", days: ["wednesday"] },
      proposerId: spam.id,
    });
    await proposeLecture(spam.client, place.id, "Kajian Spam Pertama", [
      { new: { name: "Pemateri Palsu Sekali", honorific: "Ustadz" } },
    ]);
    await proposeLecture(spam.client, otherPlace.id, "Kajian Spam Kedua");
    const follower = t.user();
    await follower.follow.add({ kind: "place", id: place.id });
    await follower.follow.add({ kind: "place", id: otherPlace.id });

    expect(await mapPins()).toEqual(
      expect.arrayContaining([
        ["Masjid Al Ikhlas", true],
        ["Musholla Al Falah", false],
      ]),
    );
    expect(await mapPins()).toHaveLength(2);
    await expect(t.anonymous().place.detail({ id: hall.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(follower.follow.add({ kind: "place", id: hall.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures.map((lecture) => lecture.title)).toEqual([
      "Kajian Tafsir Terverifikasi",
    ]);
    expect(detail.speakers).toEqual([]);
    expect(await nearbyTitle()).toEqual(["Kajian Tafsir Terverifikasi"]);
    expect(await myLecturesTitle(follower)).toEqual(["Kajian Tafsir Terverifikasi"]);
    const search = await t.anonymous().search.combined({ q: "spam" });
    expect([...search.places, ...search.lectures, ...search.speakers]).toEqual([]);
    expect(await t.anonymous().speaker.search({ q: "pemateri palsu" })).toEqual([]);

    const file = new File(
      [readFileSync(new URL("./fixtures/photos/small.webp", import.meta.url))],
      "f.webp",
    );
    await spam.client.photo.upload({ placeId: place.id, file });
    expect((await t.anonymous().photo.place({ placeId: place.id })).community).toEqual([]);
  });

  it("Speakers proposed by On Hold accounts are hidden on other people's Lectures", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const spam = await account(true);
    const fake = await seedSpeaker(t.db, { name: "Pemateri Palsu", proposerId: spam.id });
    const original = await seedSpeaker(t.db, { name: "Abdullah Hakim", status: "verified" });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Kajian Jujur",
      pattern: { kind: "weekly", days: ["wednesday"] },
      speakers: [fake.id, original.id],
    });

    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.speakers.map((speaker) => speaker.name)).toEqual(["Abdullah Hakim"]);
    expect(
      detail.lectures.flatMap((lecture) => lecture.speakers.map((speaker) => speaker.name)),
    ).toEqual(["Abdullah Hakim"]);
    const nearby = await t.anonymous().occurrence.nearby({ from: NEAR_ISTIQLAL, date: WEDNESDAY });
    expect(
      nearby.occurrences.flatMap((occurrence) =>
        occurrence.occurrence.speakers.map((speaker) => speaker.name),
      ),
    ).toEqual(["Abdullah Hakim"]);
    const search = await t.anonymous().search.combined({ q: "Kajian Jujur" });
    expect(
      search.lectures.flatMap((lecture) => lecture.speakers.map((speaker) => speaker.name)),
    ).toEqual(["Abdullah Hakim"]);
  });
});

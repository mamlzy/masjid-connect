import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.

const file = () =>
  new File([readFileSync(new URL("./fixtures/photos/small.webp", import.meta.url))], "small.webp", {
    type: "image/webp",
  });

describe("admin.speaker.merge", () => {
  const t = useSeam1();

  async function duplicated() {
    const target = await seedSpeaker(t.db, {
      name: "Adi Hidayat",
      honorific: "Ustadz",
      aliases: ["Adi Hidayat Lc"],
      status: "verified",
    });
    const source = await seedSpeaker(t.db, {
      name: "UAH",
      honorific: "Ustadz",
      aliases: ["Ustadz Adi"],
      links: ["https://www.youtube.com/@AdiHidayatOfficial"],
    });
    const place = await seedPlace(t.db, { name: "Masjid Istiqlal" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Al-Qur'an",
      pattern: { kind: "weekly", days: ["thursday"] },
      speakers: [source.id],
    });
    return { target, source, place, lecture };
  }

  it("moves Lectures, aliases and links to the target Speaker", async () => {
    const { target, source, lecture } = await duplicated();

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    const profile = await t.anonymous().speaker.profile({ id: target.id });
    expect(profile.lectures.map((listed) => listed.id)).toEqual([lecture.id]);
    expect(profile.alias).toEqual(["Adi Hidayat Lc", "UAH", "Ustadz Adi"]);
    expect(profile.links).toEqual(["https://www.youtube.com/@AdiHidayatOfficial"]);
  });

  it("the old Speaker's profile returns the target's profile, so old links keep working", async () => {
    const { target, source, lecture } = await duplicated();

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    const profile = await t.anonymous().speaker.profile({ id: source.id });
    expect(profile.id).toBe(target.id);
    expect(profile.lectures.map((listed) => listed.id)).toEqual([lecture.id]);
  });

  it("following the old Speaker after the merge means following the target", async () => {
    const { target, source } = await duplicated();
    const aisyah = t.user();

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    expect(await aisyah.follow.add({ kind: "speaker", id: source.id })).toEqual({
      followed: true,
      followerCount: 1,
    });
    expect((await aisyah.follow.list()).speakers.map((speaker) => speaker.id)).toEqual([target.id]);

    expect(await aisyah.follow.remove({ kind: "speaker", id: source.id })).toEqual({
      followed: false,
      followerCount: 0,
    });
    expect((await aisyah.follow.list()).speakers).toEqual([]);
  });

  it("the source Speaker disappears from search, and its name still finds the target by alias", async () => {
    const { target, source } = await duplicated();

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    const result = await t.anonymous().search.combined({ q: "UAH" });
    expect(result.speakers.map((speaker) => speaker.id)).toEqual([target.id]);
    expect((await t.anonymous().speaker.search({ q: "UAH" })).map((speaker) => speaker.id)).toEqual(
      [target.id],
    );
  });

  it("moves followers without duplicating those who already followed both", async () => {
    const { target, source } = await duplicated();
    const aisyah = t.user();
    const budi = t.user();
    await aisyah.follow.add({ kind: "speaker", id: source.id });
    await budi.follow.add({ kind: "speaker", id: source.id });
    await budi.follow.add({ kind: "speaker", id: target.id });

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    expect((await aisyah.follow.list()).speakers.map((speaker) => speaker.id)).toEqual([target.id]);
    expect((await budi.follow.list()).speakers.map((speaker) => speaker.id)).toEqual([target.id]);
    // Follow status of the target: two followers.
    expect(await aisyah.follow.add({ kind: "speaker", id: target.id })).toEqual({
      followed: true,
      followerCount: 2,
    });
  });

  it("a Lecture given by both lists the target once, and speaker-change Exceptions move too", async () => {
    const { target, source, place } = await duplicated();
    const shared = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tabligh Akbar",
      pattern: { kind: "one_off", date: "2026-12-19" },
      speakers: [target.id, source.id],
    });
    const other = await seedSpeaker(t.db, { name: "Budi" });
    const recurring = await seedLecture(t.db, {
      placeId: place.id,
      title: "Fiqih",
      pattern: { kind: "weekly", days: ["wednesday"] },
      speakers: [other.id],
    });
    await seedException(t.db, {
      lectureId: recurring.id,
      occurrenceDate: "2026-12-16",
      kind: "speaker_changed",
      speakerIds: [source.id],
      status: "verified",
    });

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    const detail = await t.anonymous().place.detail({ id: place.id });
    const speakerAt = (id: string) =>
      detail.lectures
        .find((lecture) => lecture.id === id)!
        .occurrences[0]!.speakers.map((speaker) => speaker.name);
    expect(speakerAt(shared.id)).toEqual(["Adi Hidayat"]);
    expect(speakerAt(recurring.id)).toEqual(["Adi Hidayat"]);
    expect(detail.speakers.map((speaker) => speaker.name).toSorted()).toEqual([
      "Adi Hidayat",
      "Budi",
    ]);
  });

  it("the target becomes Verified when the source is Verified", async () => {
    const target = await seedSpeaker(t.db, { name: "Adi Hidayat", status: "proposed" });
    const source = await seedSpeaker(t.db, { name: "UAH", status: "verified" });

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    expect((await t.anonymous().speaker.profile({ id: target.id })).status).toBe("verified");
  });

  it("Speakers previously merged into the source now point at the target", async () => {
    const { target, source, place } = await duplicated();
    const old = await seedSpeaker(t.db, { name: "Ust Adi", mergedIntoId: source.id });

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    // A Proposal form still holding the old id still reaches the target.
    const result = await t.user().lecture.propose({
      placeId: place.id,
      title: "Kajian Subuh",
      pattern: { kind: "weekly", days: ["monday"] },
      timing: { kind: "after_prayer", prayer: "fajr" },
      speakers: [{ id: old.id }],
    });
    expect(result.result).toBe("created");
    const detail = await t.anonymous().place.detail({ id: place.id });
    const fajr = detail.lectures.find((lecture) => lecture.title === "Kajian Subuh")!;
    expect(fajr.speakers.map((speaker) => speaker.id)).toEqual([target.id]);
  });

  it("pending photos from the same User on both Speakers: the source's is rejected, the target's stays pending", async () => {
    const { target, source } = await duplicated();
    const photographer = t.user();
    const other = t.user();
    await photographer.photo.proposeSpeaker({
      speakerId: source.id,
      file: file(),
    });
    const atTarget = await photographer.photo.proposeSpeaker({
      speakerId: target.id,
      file: file(),
    });
    const othersOwn = await other.photo.proposeSpeaker({ speakerId: source.id, file: file() });

    await t.admin().admin.speaker.merge({ sourceId: source.id, targetId: target.id });

    const queue = await t.admin().admin.speakerPhoto.list();
    expect(queue.map((f) => [f.id, f.speakers.id]).toSorted()).toEqual(
      [
        [atTarget.id, target.id],
        [othersOwn.id, target.id],
      ].toSorted(),
    );
    expect(t.photoStorage.files.size).toBe(2);
  });

  it("rejects the same Speaker, an already merged one, a missing one, or a non-Admin caller", async () => {
    const { target, source } = await duplicated();
    const admin = t.admin();
    await expect(
      admin.admin.speaker.merge({ sourceId: target.id, targetId: target.id }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Pilih dua Pemateri yang berbeda" });
    await expect(
      admin.admin.speaker.merge({ sourceId: crypto.randomUUID(), targetId: target.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Pemateri sumber tidak ditemukan" });

    await admin.admin.speaker.merge({ sourceId: source.id, targetId: target.id });
    const other = await seedSpeaker(t.db, { name: "Budi" });
    await expect(
      admin.admin.speaker.merge({ sourceId: other.id, targetId: source.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Pemateri tujuan tidak ditemukan" });
    const withdrawn = await seedSpeaker(t.db, { name: "Ditarik", status: "withdrawn" });
    await expect(
      admin.admin.speaker.merge({ sourceId: other.id, targetId: withdrawn.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Pemateri tujuan tidak ditemukan" });
    await expect(
      t.user().admin.speaker.merge({ sourceId: other.id, targetId: target.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedPlace } from "./support/seed.ts";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url));

const text = (b: Uint8Array) => Buffer.from(b).toString("latin1");

/** A file as the browser sends it after compressing it on the client. */
const file = (name = "small.webp", type = "image/webp") =>
  new File([fixture(name)], name, { type });

describe("photo.upload", () => {
  const t = useSeam1();

  it("stores a Community Photo through PhotoStorage and shows it in the Community Photos tab", async () => {
    const place = await seedPlace(t.db);
    const me = t.user({ displayName: "Fulan" });

    const photo = await me.photo.upload({ placeId: place.id, file: file() });

    expect(t.photoStorage.files.size).toBe(1);
    const [key, store] = [...t.photoStorage.files][0]!;
    expect(store.contentType).toBe("image/webp");
    expect(photo.url).toBe(t.photoStorage.publicUrl(key));

    const gallery = await t.anonymous().photo.place({ placeId: place.id });
    expect(gallery.community).toEqual([
      expect.objectContaining({
        id: photo.id,
        url: photo.url,
        width: 16,
        height: 12,
        lecture: null,
        uploader: expect.objectContaining({ displayName: "Fulan" }),
      }),
    ]);
    expect(gallery.archive).toEqual([]);
  });

  it("can be linked to a Lecture at that Place", async () => {
    const place = await seedPlace(t.db);
    const other = await seedPlace(t.db, { name: "Masjid Lain", location: { x: 106.9, y: -6.2 } });
    const lecture = await seedLecture(t.db, { placeId: place.id, title: "Tafsir Juz 'Amma" });
    const otherLecture = await seedLecture(t.db, { placeId: other.id });
    const me = t.user();

    const photo = await me.photo.upload({
      placeId: place.id,
      lectureId: lecture.id,
      file: file(),
    });
    expect(photo.lecture).toEqual({ id: lecture.id, title: "Tafsir Juz 'Amma" });
    const gallery = await t.anonymous().photo.place({ placeId: place.id });
    expect(gallery.community[0]!.lecture).toEqual({ id: lecture.id, title: "Tafsir Juz 'Amma" });

    await expect(
      me.photo.upload({ placeId: place.id, lectureId: otherLecture.id, file: file() }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Kajian ini tidak ada di Tempat ini" });
    expect(t.photoStorage.files.size).toBe(1);
  });

  it("photos from an On Hold account are not public until an Admin restores it", async () => {
    const place = await seedPlace(t.db);
    const onHold = t.user({ id: "on-hold-account", onHold: true });
    await t.user().photo.upload({ placeId: place.id, file: file() });

    const photo = await onHold.photo.upload({ placeId: place.id, file: file() });
    expect(photo.id).toBeDefined();

    const before = await t.anonymous().photo.place({ placeId: place.id });
    expect(before.community.map((f) => f.id)).not.toContain(photo.id);
    expect(before.community).toHaveLength(1);
    // Even the owner sees the same public view.
    expect((await onHold.photo.place({ placeId: place.id })).community).toHaveLength(1);

    await t.admin().admin.onHold.restore({ userId: "on-hold-account" });
    const after = await t.anonymous().photo.place({ placeId: place.id });
    expect(after.community.map((f) => f.id)).toContain(photo.id);
  });

  it("requires login, and only for visible Places", async () => {
    const place = await seedPlace(t.db);
    const rejected = await seedPlace(t.db, { status: "rejected" });

    await expect(
      t.anonymous().photo.upload({ placeId: place.id, file: file() }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      t.user().photo.upload({ placeId: rejected.id, file: file() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(t.anonymous().photo.place({ placeId: rejected.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(t.photoStorage.files.size).toBe(0);
  });

  it("strips EXIF (including GPS location) and XMP before storing", async () => {
    const place = await seedPlace(t.db);
    const original = fixture("exif-gps.webp");
    // The fixture really does carry camera and location metadata.
    expect(text(original)).toContain("KameraContoh");
    expect(text(original)).toContain("GPSLatitude");

    const photo = await t.user().photo.upload({ placeId: place.id, file: file("exif-gps.webp") });

    const [store] = [...t.photoStorage.files.values()];
    const saved = text(store!.body);
    expect(saved.slice(0, 4)).toBe("RIFF");
    expect(saved.slice(8, 12)).toBe("WEBP");
    for (const trace of ["EXIF", "XMP ", "KameraContoh", "GPSLatitude", "Exif"]) {
      expect(saved).not.toContain(trace);
    }
    expect(store!.body.length).toBeLessThan(original.length);
    expect(photo).toMatchObject({ width: 16, height: 12 });
  });

  it("limits each account to 5 photos per day, by the context clock", async () => {
    const place = await seedPlace(t.db);
    const me = t.user();
    const upload = () => me.photo.upload({ placeId: place.id, file: file() });

    expect(await me.photo.quota()).toEqual({ limit: 5, used: 0, remaining: 5 });
    for (let i = 0; i < 5; i++) {
      await upload();
      t.clock.advance(60 * 60_000);
    }
    expect(await me.photo.quota()).toEqual({ limit: 5, used: 5, remaining: 0 });
    await expect(upload()).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Batas 5 foto per hari sudah tercapai. Coba lagi besok.",
    });
    expect(t.photoStorage.files.size).toBe(5);

    // Another account has its own quota.
    await t.user().photo.upload({ placeId: place.id, file: file() });

    // 24 hours after the first photo, one slot opens up.
    t.clock.set(new Date(new Date("2026-12-16T19:00:00+07:00").getTime() + 1));
    expect(await me.photo.quota()).toMatchObject({ used: 4, remaining: 1 });
    await upload();
    await expect(upload()).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("rejects a file that is not WebP, even when the client sends type image/webp", async () => {
    const place = await seedPlace(t.db);
    const me = t.user();

    for (const upload of [file("photo.jpg", "image/webp"), file("photo.jpg", "image/jpeg")]) {
      await expect(me.photo.upload({ placeId: place.id, file: upload })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Foto harus berformat WebP",
      });
    }
    expect(t.photoStorage.files.size).toBe(0);
  });

  it("rejects uncompressed photos: file too large or side too long", async () => {
    const place = await seedPlace(t.db);
    const me = t.user();

    const width = file("too-wide.webp");
    await expect(me.photo.upload({ placeId: place.id, file: width })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Foto terlalu besar. Sisi terpanjang maksimal 2000 px.",
    });

    // A valid WebP padded with extra bytes past 1 MB.
    const large = new File([fixture("small.webp"), new Uint8Array(1_100_000)], "large.webp", {
      type: "image/webp",
    });
    await expect(me.photo.upload({ placeId: place.id, file: large })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Foto terlalu besar. Ukuran maksimal 1 MB.",
    });
    expect(t.photoStorage.files.size).toBe(0);
  });
});

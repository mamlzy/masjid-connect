import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/seed.ts";

const file = () =>
  new File([readFileSync(new URL("./fixtures/photos/small.webp", import.meta.url))], "f.webp", {
    type: "image/webp",
  });

describe("foto.laporkan", () => {
  const t = useSeam1();

  async function preparePhoto() {
    const place = await seedPlace(t.db, { name: "Masjid Nurul Iman" });
    const uploader = t.user({ displayName: "Pengunggah" });
    const photo = await uploader.photo.upload({ placeId: place.id, file: file() });
    return { place, uploader, photo };
  }

  it("menyimpan Laporan untuk ditinjau Admin", async () => {
    const { place, photo } = await preparePhoto();
    const reporter = t.user({ displayName: "Pelapor" });

    await reporter.photo.report({ photoId: photo.id, reason: "spam", note: "Iklan" });
    t.clock.advance(60_000);
    await t.user({ displayName: "Pelapor Dua" }).photo.report({
      photoId: photo.id,
      reason: "inappropriate",
    });

    const queue = await t.admin().admin.report.list();
    expect(queue).toEqual([
      {
        photo: expect.objectContaining({
          id: photo.id,
          url: photo.url,
          place: { id: place.id, name: "Masjid Nurul Iman" },
          uploader: expect.objectContaining({ displayName: "Pengunggah" }),
        }),
        reports: [
          expect.objectContaining({
            reason: "spam",
            note: "Iklan",
            reporter: expect.objectContaining({ displayName: "Pelapor" }),
          }),
          expect.objectContaining({
            reason: "inappropriate",
            note: null,
            reporter: expect.objectContaining({ displayName: "Pelapor Dua" }),
          }),
        ],
      },
    ]);
  });

  it("satu Pengguna hanya bisa melaporkan satu foto sekali", async () => {
    const { place, photo } = await preparePhoto();
    const reporter = t.user();
    await reporter.photo.report({ photoId: photo.id, reason: "spam" });

    await expect(
      reporter.photo.report({ photoId: photo.id, reason: "inappropriate" }),
    ).rejects.toMatchObject({ code: "CONFLICT", message: "Kamu sudah melaporkan foto ini" });

    const [item] = await t.admin().admin.report.list();
    expect(item!.reports).toHaveLength(1);
    // Tombol Laporkan bisa menandai foto yang sudah dilaporkan.
    const gallery = await reporter.photo.place({ placeId: place.id });
    expect(gallery.community[0]).toMatchObject({ reportedByMe: true });
    expect((await t.anonymous().photo.place({ placeId: place.id })).community[0]).toMatchObject({
      reportedByMe: false,
    });
  });

  it("tidak bisa melaporkan foto sendiri, foto yang tidak tampil, atau tanpa login", async () => {
    const { uploader, photo } = await preparePhoto();
    const place = await seedPlace(t.db, { name: "Lain", location: { x: 107, y: -6.9 } });
    const onHoldPhoto = await t
      .user({ onHold: true })
      .photo.upload({ placeId: place.id, file: file() });

    await expect(
      uploader.photo.report({ photoId: photo.id, reason: "spam" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Kamu tidak bisa melaporkan fotomu sendiri",
    });
    await expect(
      t.user().photo.report({ photoId: onHoldPhoto.id, reason: "spam" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      t.anonymous().photo.report({ photoId: photo.id, reason: "spam" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await t.admin().admin.report.list()).toEqual([]);
  });

  it("antrean Laporan khusus Admin", async () => {
    await expect(t.user().admin.report.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("admin.laporan: hapus dan abaikan", () => {
  const t = useSeam1();

  async function reportedPhoto(uploader = t.user({ displayName: "Pengunggah" })) {
    const place = await seedPlace(t.db, { name: "Masjid Nurul Iman" });
    const photo = await uploader.photo.upload({ placeId: place.id, file: file() });
    await t.user().photo.report({ photoId: photo.id, reason: "spam" });
    return { place, photo, uploader };
  }

  it("menghapus foto: langsung hilang dari publik, berkasnya dibuang, Laporannya selesai", async () => {
    const { place, photo } = await reportedPhoto();
    expect(t.photoStorage.files.size).toBe(1);

    await t.admin().admin.report.remove({ photoId: photo.id });

    expect((await t.anonymous().photo.place({ placeId: place.id })).community).toEqual([]);
    expect(t.photoStorage.files.size).toBe(0);
    expect(await t.admin().admin.report.list()).toEqual([]);
    await expect(t.admin().admin.report.remove({ photoId: photo.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("mengabaikan Laporan: foto tetap tampil dan keluar dari antrean", async () => {
    const { place, photo } = await reportedPhoto();

    await t.admin().admin.report.dismiss({ photoId: photo.id });

    expect(await t.admin().admin.report.list()).toEqual([]);
    expect((await t.anonymous().photo.place({ placeId: place.id })).community).toHaveLength(1);
    expect(t.photoStorage.files.size).toBe(1);
    await expect(t.admin().admin.report.dismiss({ photoId: photo.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("hapus dan abaikan khusus Admin", async () => {
    const { photo } = await reportedPhoto();
    const regular = t.user();
    await expect(regular.admin.report.remove({ photoId: photo.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(regular.admin.report.dismiss({ photoId: photo.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("Ditahan karena foto dihapus Admin", () => {
  const t = useSeam1();

  /** Pengunggah dengan `n` foto yang semuanya sudah dilaporkan. */
  async function uploaderWithPhoto(n: number) {
    const place = await seedPlace(t.db, { name: "Masjid Nurul Iman" });
    const id = "pengunggah-foto";
    const uploader = t.user({ id, displayName: "Pengunggah" });
    const reporter = t.user();
    const photos = [];
    for (let i = 0; i < n; i++) {
      const f = await uploader.photo.upload({ placeId: place.id, file: file() });
      await reporter.photo.report({ photoId: f.id, reason: "spam" });
      photos.push(f);
    }
    const gallery = async () =>
      (await t.anonymous().photo.place({ placeId: place.id })).community.map((f) => f.id);
    const onHold = async () => (await t.admin().admin.onHold.list()).some((a) => a.id === id);
    return { id, photos, gallery, onHold };
  }

  it("akun dengan dua foto dihapus Admin menjadi Ditahan dan foto lainnya ikut tersembunyi", async () => {
    const { photos, gallery, onHold } = await uploaderWithPhoto(3);
    const admin = t.admin();

    await admin.admin.report.remove({ photoId: photos[0]!.id });
    expect(await onHold()).toBe(false);
    expect(await gallery()).toHaveLength(2);

    await admin.admin.report.remove({ photoId: photos[1]!.id });
    expect(await onHold()).toBe(true);
    expect(await gallery()).toEqual([]);
    // Admin melihat alasannya saat meninjau akun.
    expect(await admin.admin.onHold.list()).toEqual([
      expect.objectContaining({ displayName: "Pengunggah", removedPhotos: 2 }),
    ]);
  });

  it("foto yang dihapus sebelum akun dipulihkan tidak dihitung lagi", async () => {
    const { id, photos, gallery, onHold } = await uploaderWithPhoto(5);
    const admin = t.admin();
    await admin.admin.report.remove({ photoId: photos[0]!.id });
    await admin.admin.report.remove({ photoId: photos[1]!.id });
    await admin.admin.onHold.restore({ userId: id });
    expect(await gallery()).toHaveLength(3);

    await admin.admin.report.remove({ photoId: photos[2]!.id });
    expect(await onHold()).toBe(false);
    await admin.admin.report.remove({ photoId: photos[3]!.id });
    expect(await onHold()).toBe(true);
  });

  it("mengabaikan Laporan tidak dihitung", async () => {
    const { photos, onHold } = await uploaderWithPhoto(2);
    const admin = t.admin();
    await admin.admin.report.dismiss({ photoId: photos[0]!.id });
    await admin.admin.report.remove({ photoId: photos[1]!.id });
    expect(await onHold()).toBe(false);
  });
});

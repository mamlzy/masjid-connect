import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedSpeaker } from "./support/seed.ts";

const fixture = (name: string, type = "image/webp") =>
  new File([readFileSync(new URL(`./fixtures/photos/${name}`, import.meta.url))], name, { type });
const file = () => fixture("small.webp");

describe("foto Pemateri", () => {
  const t = useSeam1();

  const profilePhoto = async (id: string) => (await t.anonymous().speaker.profile({ id })).photo;

  it("foto usulan Pengguna masuk antrean dan baru tampil setelah disetujui Admin", async () => {
    const p = await seedSpeaker(t.db, { name: "Adi Hidayat", status: "verified" });

    const proposal = await t
      .user({ displayName: "Fotografer" })
      .photo.proposeSpeaker({ speakerId: p.id, file: file() });
    expect(proposal).toEqual({ id: expect.any(String), status: "pending" });
    expect(await profilePhoto(p.id)).toBeNull();

    const admin = t.admin();
    const queue = await admin.admin.speakerPhoto.list();
    expect(queue).toEqual([
      expect.objectContaining({
        id: proposal.id,
        url: expect.stringMatching(/^https:\/\/photos\.test\//),
        speakers: expect.objectContaining({ id: p.id, name: "Adi Hidayat", currentPhoto: null }),
        uploader: expect.objectContaining({ displayName: "Fotografer" }),
      }),
    ]);

    await admin.admin.speakerPhoto.decide({ id: proposal.id, decision: "approve" });

    expect(await profilePhoto(p.id)).toBe(queue[0]!.url);
    expect(await admin.admin.speakerPhoto.list()).toEqual([]);
    await expect(
      admin.admin.speakerPhoto.decide({ id: proposal.id, decision: "reject" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("foto yang ditolak tidak tampil dan berkasnya dibuang", async () => {
    const p = await seedSpeaker(t.db);
    const { id } = await t.user().photo.proposeSpeaker({ speakerId: p.id, file: file() });
    expect(t.photoStorage.files.size).toBe(1);

    await t.admin().admin.speakerPhoto.decide({ id, decision: "reject" });

    expect(await profilePhoto(p.id)).toBeNull();
    expect(t.photoStorage.files.size).toBe(0);
    expect(await t.admin().admin.speakerPhoto.list()).toEqual([]);
  });

  it("foto yang disetujui belakangan menggantikan foto sebelumnya", async () => {
    const p = await seedSpeaker(t.db);
    const admin = t.admin();
    const old = await t.user().photo.proposeSpeaker({ speakerId: p.id, file: file() });
    const proposed = await t.user().photo.proposeSpeaker({ speakerId: p.id, file: file() });
    await admin.admin.speakerPhoto.decide({ id: old.id, decision: "approve" });
    const oldUrl = await profilePhoto(p.id);

    const [pending] = await admin.admin.speakerPhoto.list();
    expect(pending).toMatchObject({ id: proposed.id, speakers: { currentPhoto: oldUrl } });
    t.clock.advance(60_000);
    await admin.admin.speakerPhoto.decide({ id: proposed.id, decision: "approve" });

    expect(await profilePhoto(p.id)).toBe(pending!.url);
  });

  it("satu foto menunggu per Pengguna per Pemateri", async () => {
    const p = await seedSpeaker(t.db);
    const user = t.user();
    await user.photo.proposeSpeaker({ speakerId: p.id, file: file() });

    await expect(
      user.photo.proposeSpeaker({ speakerId: p.id, file: file() }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Fotomu untuk Pemateri ini masih menunggu persetujuan Admin",
    });
    expect(t.photoStorage.files.size).toBe(1);
  });

  it("menolak Pemateri yang tidak ada atau sudah digabung, berkas bukan WebP, dan anonim", async () => {
    const target = await seedSpeaker(t.db, { name: "Adi Hidayat" });
    const merged = await seedSpeaker(t.db, { name: "UAH", mergedIntoId: target.id });
    for (const speakerId of [crypto.randomUUID(), merged.id]) {
      await expect(
        t.user().photo.proposeSpeaker({ speakerId, file: file() }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await expect(
      t.user().photo.proposeSpeaker({
        speakerId: target.id,
        file: fixture("photo.jpg", "image/webp"),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Foto harus berformat WebP" });
    await expect(
      t.anonymous().photo.proposeSpeaker({ speakerId: target.id, file: file() }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(t.photoStorage.files.size).toBe(0);
  });

  it("antrean foto Pemateri khusus Admin", async () => {
    const regular = t.user();
    await expect(regular.admin.speakerPhoto.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      regular.admin.speakerPhoto.decide({ id: crypto.randomUUID(), decision: "approve" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

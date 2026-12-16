import { speakerFollows } from "@workspace/db";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedSpeaker, seedPlace } from "./support/tanam.ts";

describe("ikuti: Ikuti dan berhenti Ikuti Tempat", () => {
  const t = useSeam1();

  it("jumlah pengikut Tempat tampil di detail Tempat dan turun saat berhenti Ikuti", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Nurul Iman" });
    const aisyah = t.user();
    const budi = t.user();

    expect((await t.anonymous().place.detail({ id: place.id })).followerCount).toBe(0);

    await aisyah.follow.add({ kind: "place", id: place.id });
    await budi.follow.add({ kind: "place", id: place.id });
    expect((await t.anonymous().place.detail({ id: place.id })).followerCount).toBe(2);

    await budi.follow.remove({ kind: "place", id: place.id });
    expect((await t.anonymous().place.detail({ id: place.id })).followerCount).toBe(1);
  });

  it("Ikuti dua kali tetap dihitung satu", async () => {
    const place = await seedPlace(t.db);
    const aisyah = t.user();

    await aisyah.follow.add({ kind: "place", id: place.id });
    const result = await aisyah.follow.add({ kind: "place", id: place.id });

    expect(result).toEqual({ followed: true, followerCount: 1 });
  });

  it("daftar Ikuti berisi Tempat dan Pemateri yang diikuti Pengguna itu saja", async () => {
    const istiqlal = await seedPlace(t.db, { name: "Masjid Istiqlal" });
    const cutMeutia = await seedPlace(t.db, { name: "Masjid Cut Meutia" });
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const aisyah = t.user();
    const budi = t.user();

    await aisyah.follow.add({ kind: "place", id: istiqlal.id });
    await aisyah.follow.add({ kind: "speaker", id: fauzan.id });
    await budi.follow.add({ kind: "place", id: cutMeutia.id });

    const list = await aisyah.follow.list();
    expect(list.places.map((x) => x.name)).toEqual(["Masjid Istiqlal"]);
    expect(list.speakers).toEqual([
      {
        id: fauzan.id,
        name: "Ahmad Fauzan",
        honorific: "Ustadz",
        gender: "male",
        status: "proposed",
      },
    ]);

    await aisyah.follow.remove({ kind: "speaker", id: fauzan.id });
    expect((await aisyah.follow.list()).speakers).toEqual([]);
  });

  it("butuh login", async () => {
    const place = await seedPlace(t.db);
    await expect(t.anonymous().follow.add({ kind: "place", id: place.id })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(t.anonymous().follow.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("Tempat atau Pemateri yang tidak ada (atau Tempat Ditolak) tidak bisa diikuti", async () => {
    const rejected = await seedPlace(t.db, { status: "rejected" });
    const aisyah = t.user();

    await expect(aisyah.follow.add({ kind: "place", id: rejected.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      aisyah.follow.add({ kind: "speaker", id: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("ikuti: Pemateri yang sudah digabung", () => {
  const t = useSeam1();

  it("tidak muncul di daftar Ikuti, meski baris Ikuti-nya tertinggal", async () => {
    const target = await seedSpeaker(t.db, { name: "Adi Hidayat" });
    const source = await seedSpeaker(t.db, { name: "UAH", mergedIntoId: target.id });
    const aisyah = t.user({ id: "aisyah" });
    await aisyah.follow.list(); // membuat baris Pengguna
    await t.db
      .insert(speakerFollows)
      .values({ userId: "aisyah", speakerId: source.id, createdAt: t.clock.now() });

    expect((await aisyah.follow.list()).speakers).toEqual([]);
  });
});

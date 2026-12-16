import { describe, expect, it } from "vitest";

import { importOsmPlaces } from "../src/osm/import.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedPlace } from "./support/seed.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB. Kajian contoh: tiap Rabu 19:30.
const WEDNESDAY = "2026-12-16";
const THURSDAY = "2026-12-17";

describe("Usulan Edit Kajian", () => {
  const t = useSeam1();

  async function prepare() {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const ustadz = await seedSpeaker(t.db, { name: "Ahmad Fauzan" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
      speakers: [ustadz.id],
    });
    return { place, ustadz, lecture };
  }

  const lectureAt = async (placeId: string, lectureId: string, date = WEDNESDAY) =>
    (await t.anonymous().place.detail({ id: placeId, date })).lectures.find(
      (k) => k.id === lectureId,
    );

  it("tidak mengubah data sebelum Terverifikasi; data lama tampil dengan ringkasan usulan", async () => {
    const { place, lecture } = await prepare();

    const result = await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "20:00" },
    });
    expect(result.result).toBe("created");

    const old = await lectureAt(place.id, lecture.id);
    expect(old?.pattern).toEqual({ kind: "weekly", days: ["wednesday"] });
    expect(old?.occurrences.map((s) => [s.date, s.startTime])).toEqual([[WEDNESDAY, "19:30"]]);

    const proposals = await t.anonymous().editProposal.list({ placeId: place.id });
    expect(proposals).toEqual([
      expect.objectContaining({
        id: result.editProposal.id,
        target: { kind: "lecture", id: lecture.id },
        discontinue: false,
        details: [
          {
            label: "Jadwal",
            old: "Setiap Rabu · 19:30 WIB",
            new: "Setiap Kamis · 20:00 WIB",
          },
        ],
      }),
    ]);
    expect(await t.anonymous().editProposal.list({ lectureId: lecture.id })).toHaveLength(1);
  });

  async function correctConfirmation(id: string, count = 3) {
    for (let i = 0; i < count; i++) {
      await t.user().confirmation.give({ kind: "edit_proposal", id, value: "correct" });
    }
  }

  it("menerapkan perubahan setelah Terverifikasi lewat Konfirmasi", async () => {
    const { place, lecture } = await prepare();
    const replacement = await seedSpeaker(t.db, { name: "Budi Santoso" });
    const { editProposal } = await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "20:00" },
      speakers: [{ id: replacement.id }],
      topic: "Kitab Riyadhus Shalihin",
      audience: "men",
    });

    await correctConfirmation(editProposal.id);

    const updated = await lectureAt(place.id, lecture.id);
    expect(updated).toMatchObject({
      pattern: { kind: "weekly", days: ["thursday"] },
      topic: "Kitab Riyadhus Shalihin",
      audience: "men",
      speakers: [expect.objectContaining({ id: replacement.id })],
    });
    expect(updated?.occurrences.map((s) => [s.date, s.startTime])).toEqual([[THURSDAY, "20:00"]]);
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
  });

  it("menerapkan perubahan setelah disetujui Admin", async () => {
    const { place, lecture } = await prepare();
    const { editProposal } = await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Tafsir Al-Mulk",
    });

    const admin = t.admin();
    const queue = await admin.admin.queue.list({ kind: "edit_proposal" });
    expect(queue).toEqual([
      expect.objectContaining({
        id: editProposal.id,
        title: "Edit Kajian · Tafsir Juz 'Amma",
        subtitle: "Masjid Al Ikhlas",
        details: [{ label: "Judul", value: "Tafsir Juz 'Amma → Tafsir Al-Mulk" }],
        link: { label: "Lihat Kajian", href: `/kajian/${lecture.id}` },
        confirmation: { correct: 0, incorrect: 0 },
      }),
    ]);
    await admin.admin.queue.decide({
      kind: "edit_proposal",
      id: editProposal.id,
      decision: "approve",
    });

    expect((await lectureAt(place.id, lecture.id))?.title).toBe("Tafsir Al-Mulk");
    expect(await admin.admin.queue.list({ kind: "edit_proposal" })).toEqual([]);
  });

  it("ditolak Admin: data tetap, usulan hilang", async () => {
    const { place, lecture } = await prepare();
    const { editProposal } = await t.user().editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Tafsir Al-Mulk",
    });
    await t
      .admin()
      .admin.queue.decide({ kind: "edit_proposal", id: editProposal.id, decision: "reject" });

    expect((await lectureAt(place.id, lecture.id))?.title).toBe("Tafsir Juz 'Amma");
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
  });

  describe("sudah tidak ada (Berhenti)", () => {
    it("setelah Terverifikasi, Kajian Berhenti dan hilang dari peta", async () => {
      const { place, lecture } = await prepare();
      const { editProposal } = await t
        .user()
        .editProposal.proposeLecture({ lectureId: lecture.id, discontinue: true });

      const proposals = await t.anonymous().editProposal.list({ lectureId: lecture.id });
      expect(proposals).toEqual([expect.objectContaining({ discontinue: true, details: [] })]);
      expect(await lectureAt(place.id, lecture.id)).toBeDefined();

      await correctConfirmation(editProposal.id);

      expect(await lectureAt(place.id, lecture.id)).toBeUndefined();
      const map = await t.anonymous().map.place({
        bounds: { west: 106.8, south: -6.2, east: 106.9, north: -6.1 },
        zoom: 16,
      });
      expect(map.places).toEqual([expect.objectContaining({ id: place.id, hasLecture: false })]);
    });

    it("tidak bisa digabung dengan perubahan lain", async () => {
      const { lecture } = await prepare();
      await expect(
        t
          .user()
          .editProposal.proposeLecture({ lectureId: lecture.id, discontinue: true, title: "X" }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Usulan berhenti tidak bisa digabung dengan perubahan lain",
      });
    });

    it("tidak ada kedaluwarsa otomatis: Kajian lama tanpa Konfirmasi tetap tampil", async () => {
      const { place, lecture } = await prepare();
      t.clock.advance(400 * 24 * 60 * 60_000);
      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(detail.lectures.map((k) => k.id)).toEqual([lecture.id]);
    });
  });
});

/** Satu masjid hasil impor OSM (data contoh). */
const feature = (tags: Record<string, string>, location = { lng: 106.8013, lat: -6.2355 }) => ({
  type: "node" as const,
  id: 101,
  location,
  tags: { amenity: "place_of_worship", religion: "muslim", ...tags },
});

describe("Usulan Edit Tempat", () => {
  const t = useSeam1();

  const runImport = (f: ReturnType<typeof feature>) =>
    importOsmPlaces(t.db, [f], { now: t.clock.now(), source: "contoh" });

  async function approve(id: string) {
    await t.admin().admin.queue.decide({ kind: "edit_proposal", id, decision: "approve" });
  }

  it("koreksi Tempat OSM yang Terverifikasi tidak tertimpa impor ulang", async () => {
    await runImport(feature({ name: "Masjid Al Azhr", "addr:street": "Jl. Sisingamangaraja" }));
    const start = await t.anonymous().place.fromOsm({ type: "node", id: 101 });

    const { editProposal } = await t.user().editProposal.proposePlace({
      placeId: start.id,
      name: "Masjid Agung Al-Azhar",
      location: { lng: 106.8015, lat: -6.2358 },
    });
    // Sebelum Terverifikasi, data lama tetap tampil.
    expect((await t.anonymous().place.detail({ id: start.id })).name).toBe("Masjid Al Azhr");
    expect(await t.anonymous().editProposal.list({ placeId: start.id })).toEqual([
      expect.objectContaining({
        target: { kind: "place", id: start.id },
        details: [
          { label: "Nama", old: "Masjid Al Azhr", new: "Masjid Agung Al-Azhar" },
          expect.objectContaining({ label: "Posisi", old: "-6.235500, 106.801300" }),
        ],
      }),
    ]);
    await approve(editProposal.id);

    t.clock.advance(30 * 24 * 60 * 60_000);
    await runImport(
      feature({ name: "Masjid Al Azhr", "addr:street": "Jl. Sisingamangaraja No. 1" }),
    );

    expect(await t.anonymous().place.detail({ id: start.id })).toMatchObject({
      name: "Masjid Agung Al-Azhar",
      location: { lng: 106.8015, lat: -6.2358 },
      timeZone: "WIB",
      // Kolom yang tidak dikoreksi tetap mengikuti OSM.
      address: "Jl. Sisingamangaraja No. 1",
    });
  });

  it("fasilitas bisa diusulkan dan tampil di detail Tempat setelah Terverifikasi", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const { editProposal } = await t.user().editProposal.proposePlace({
      placeId: place.id,
      facilities: ["ablution_area", "motorcycle_parking", "womens_area"],
    });
    expect((await t.anonymous().place.detail({ id: place.id })).facilities).toEqual([]);
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([
      expect.objectContaining({
        details: [
          { label: "Fasilitas", old: null, new: "Area akhwat, Parkir motor, Tempat wudhu" },
        ],
      }),
    ]);

    await approve(editProposal.id);

    expect((await t.anonymous().place.detail({ id: place.id })).facilities.toSorted()).toEqual([
      "ablution_area",
      "motorcycle_parking",
      "womens_area",
    ]);
  });

  it("menolak posisi di luar Indonesia dan usulan tanpa perubahan", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const p = t.user();
    await expect(
      p.editProposal.proposePlace({ placeId: place.id, location: { lat: 1.29, lng: 103.85 } }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Titik ini di luar wilayah Indonesia",
    });
    await expect(
      p.editProposal.proposePlace({ placeId: place.id, name: "Masjid Al Ikhlas" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Tidak ada yang berubah dari data sekarang",
    });
  });
});

describe("Usulan Edit: aturan Usulan", () => {
  const t = useSeam1();

  async function verifiedLecture() {
    const place = await seedPlace(t.db, { name: "Masjid Al Ikhlas" });
    const lecture = await seedLecture(t.db, { placeId: place.id, title: "Tafsir Juz 'Amma" });
    return { place, lecture };
  }

  it("memakai batas harian Usulan", async () => {
    const { lecture } = await verifiedLecture();
    const newAccount = t.user({ createdAt: t.clock.now() });
    for (let i = 1; i <= 5; i++) {
      await newAccount.editProposal.proposeLecture({ lectureId: lecture.id, title: `Judul ${i}` });
    }
    expect(await newAccount.proposal.quota()).toMatchObject({ used: 5, remaining: 0 });
    await expect(
      newAccount.editProposal.proposeLecture({ lectureId: lecture.id, title: "Judul 6" }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("hanya untuk Kajian yang sudah Terverifikasi", async () => {
    const place = await seedPlace(t.db);
    const lecture = await seedLecture(t.db, { placeId: place.id, status: "proposed" });
    await expect(
      t.user().editProposal.proposeLecture({ lectureId: lecture.id, title: "Lain" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("usulan yang sama dari akun lain tidak disimpan dua kali", async () => {
    const { lecture } = await verifiedLecture();
    const fields = { lectureId: lecture.id, timing: { kind: "fixed" as const, time: "20:00" } };
    const first = await t.user().editProposal.proposeLecture(fields);
    const second = await t.user().editProposal.proposeLecture(fields);
    expect(second).toEqual({ result: "already_exists", editProposal: first.editProposal });
  });

  it("pengusul tidak bisa mengonfirmasi Usulan Edit-nya sendiri", async () => {
    const { lecture } = await verifiedLecture();
    const proposer = t.user();
    const { editProposal } = await proposer.editProposal.proposeLecture({
      lectureId: lecture.id,
      title: "Lain",
    });
    await expect(
      proposer.confirmation.give({ kind: "edit_proposal", id: editProposal.id, value: "correct" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("Ditolak lewat Konfirmasi: data tetap dan dihitung untuk Ditahan", async () => {
    const { place, lecture } = await verifiedLecture();
    const proposer = t.user();
    const ids: string[] = [];
    for (const title of ["Spam 1", "Spam 2", "Spam 3"]) {
      const { editProposal } = await proposer.editProposal.proposeLecture({
        lectureId: lecture.id,
        title,
      });
      ids.push(editProposal.id);
      for (let i = 0; i < 3; i++) {
        await t
          .user()
          .confirmation.give({ kind: "edit_proposal", id: editProposal.id, value: "incorrect" });
      }
    }
    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures.map((k) => k.title)).toEqual(["Tafsir Juz 'Amma"]);

    // Ditahan: Usulan Edit berikutnya tidak tampil ke publik maupun di antrean Admin.
    await proposer.editProposal.proposeLecture({ lectureId: lecture.id, title: "Spam 4" });
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
    expect(await t.admin().admin.queue.list({ kind: "edit_proposal" })).toEqual([]);
    expect((await t.admin().admin.onHold.list()).map((a) => a.proposal.rejected)).toEqual([3]);
  });

  it("Admin bisa menetapkan Berhenti langsung; Usulan Edit-nya ikut hilang", async () => {
    const { place, lecture } = await verifiedLecture();
    await t.user().editProposal.proposeLecture({ lectureId: lecture.id, title: "Lain" });
    const admin = t.admin();
    await admin.admin.lecture.discontinue({ id: lecture.id });
    expect((await t.anonymous().place.detail({ id: place.id })).lectures).toEqual([]);
    expect(await t.anonymous().editProposal.list({ placeId: place.id })).toEqual([]);
    expect(await admin.admin.queue.list({ kind: "edit_proposal" })).toEqual([]);
  });
});

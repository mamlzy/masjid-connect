import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

/** Aula di Jakarta Pusat; titik-titik lain di file ini diukur dari sini. */
const HALL = { lat: -6.1702, lng: 106.8313 };

/** Geser titik ke utara sekian meter (1° lintang ≈ 111,32 km). */
const north = (point: { lat: number; lng: number }, meter: number) => ({
  ...point,
  lat: point.lat + meter / 111_320,
});

/** Kotak peta di sekitar titik, cukup dekat untuk pin tanpa cluster. */
const nearby = (point: { lat: number; lng: number }) => ({
  bounds: {
    west: point.lng - 0.01,
    south: point.lat - 0.01,
    east: point.lng + 0.01,
    north: point.lat + 0.01,
  },
  zoom: 16,
});

describe("tempat.usulkan", () => {
  const t = useSeam1();

  const seedInHall = (name: string) =>
    seedPlace(t.db, { name, location: { x: HALL.lng, y: HALL.lat } });

  it("Usulan Tempat tersimpan dengan koordinat, jenis, patokan, dan zona waktu, lalu tampil sebagai Usulan di peta", async () => {
    const result = await t.user().place.propose({
      kind: "building",
      name: "Aula Serbaguna RW 05",
      landmark: "Belakang pos ronda, sebelah lapangan voli",
      location: HALL,
    });

    expect(result.result).toBe("created");
    const id = result.result === "created" ? result.place.id : "";
    const detail = await t.anonymous().place.detail({ id });
    expect(detail).toMatchObject({
      kind: "building",
      name: "Aula Serbaguna RW 05",
      address: "Belakang pos ronda, sebelah lapangan voli",
      location: HALL,
      timeZone: "WIB",
      status: "proposed",
    });

    const map = await t.anonymous().map.place(nearby(HALL));
    expect(map.places.map((p) => [p.id, p.status])).toEqual([[id, "proposed"]]);
  });

  it("zona waktu diturunkan dari koordinat pin", async () => {
    const client = t.user();
    const zone = async (location: { lat: number; lng: number }) => {
      const result = await client.place.propose({
        kind: "musalla",
        name: "Musholla Baru",
        location,
      });
      if (result.result !== "created") throw new Error("duplicate");
      return (await t.anonymous().place.detail({ id: result.place.id })).timeZone;
    };

    expect(await zone({ lat: -5.1477, lng: 119.4327 })).toBe("WITA"); // Makassar
    expect(await zone({ lat: -2.5337, lng: 140.7181 })).toBe("WIT"); // Jayapura
    expect(await zone({ lat: -0.0263, lng: 109.3425 })).toBe("WIB"); // Pontianak
  });

  it("pin di luar Indonesia ditolak", async () => {
    await expect(
      t.user().place.propose({
        kind: "mosque",
        name: "Masjid Sultan",
        location: { lat: 1.3022, lng: 103.8591 }, // Singapura
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Titik ini di luar wilayah Indonesia",
    });
  });

  it("anonim harus masuk dulu", async () => {
    await expect(
      t.anonymous().place.propose({ kind: "building", name: "Aula", location: HALL }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  describe("cek duplikat (radius 50 m, nama mirip)", () => {
    it("Tempat bernama mirip dalam 50 m ditawarkan, dan tidak ada yang disimpan", async () => {
      const exists = await seedInHall("Masjid Al-Ikhlas");

      const result = await t.user().place.propose({
        kind: "mosque",
        name: "masjid al ikhlas",
        location: north(HALL, 30),
      });

      expect(result).toMatchObject({
        result: "duplicate",
        duplicates: [
          { id: exists.id, name: "Masjid Al-Ikhlas", kind: "mosque", status: "verified" },
        ],
      });
      if (result.result !== "duplicate") return;
      expect(result.duplicates[0]!.distanceMeters).toBeCloseTo(30, 0);
      const map = await t.anonymous().map.place(nearby(HALL));
      expect(map.places.map((p) => p.id)).toEqual([exists.id]);
    });

    it("nama yang ditulis sedikit berbeda tetap dianggap mirip", async () => {
      const exists = await seedInHall("Musholla Nurul Huda");

      const check = await t.user().place.checkDuplicates({
        name: "Mushola Nurul Hudaa",
        location: north(HALL, 10),
      });

      expect(check.map((m) => m.id)).toEqual([exists.id]);
    });

    it("nama mirip tapi lebih dari 50 m bukan duplikat", async () => {
      await seedInHall("Masjid Al-Ikhlas");

      const check = await t.user().place.checkDuplicates({
        name: "Masjid Al-Ikhlas",
        location: north(HALL, 80),
      });

      expect(check).toEqual([]);
    });

    it("Tempat lain di dekatnya dengan nama berbeda bukan duplikat", async () => {
      await seedInHall("Masjid Al-Ikhlas");
      await seedInHall("Masjid Nurul Iman");

      const check = await t.user().place.checkDuplicates({
        name: "Masjid Baitul Makmur",
        location: north(HALL, 5),
      });

      expect(check).toEqual([]);
    });

    it("Tempat Ditolak tidak ditawarkan", async () => {
      await seedPlace(t.db, {
        name: "Aula Serbaguna",
        status: "rejected",
        location: { x: HALL.lng, y: HALL.lat },
      });

      const check = await t
        .user()
        .place.checkDuplicates({ name: "Aula Serbaguna", location: HALL });

      expect(check).toEqual([]);
    });

    it('"Bukan, ini Tempat lain" tetap menyimpan Usulan', async () => {
      const exists = await seedInHall("Gedung Dakwah");

      const result = await t.user().place.propose({
        kind: "building",
        name: "Gedung Dakwah Lantai 2",
        location: north(HALL, 5),
        notDuplicate: true,
      });

      expect(result.result).toBe("created");
      const map = await t.anonymous().map.place(nearby(HALL));
      expect(map.places).toHaveLength(2);
      expect(map.places.map((p) => p.id)).toContain(exists.id);
    });
  });

  /** Usulan Tempat baru milik `pengusul`, di titik `lokasi`. */
  async function placeProposal(proposer = t.user(), location = HALL, name = "Aula Serbaguna") {
    const result = await proposer.place.propose({ kind: "building", name, location });
    if (result.result !== "created") throw new Error("duplicate");
    return result.place.id;
  }

  describe("Konfirmasi", () => {
    it("Tempat Usulan menjadi Terverifikasi pada Konfirmasi benar ketiga", async () => {
      const id = await placeProposal();
      const give = () => t.user().confirmation.give({ kind: "place", id, value: "correct" });

      await give();
      expect(await give()).toMatchObject({ status: "proposed", correct: 2 });
      expect(await give()).toMatchObject({ status: "verified", correct: 3 });

      expect((await t.anonymous().place.detail({ id })).status).toBe("verified");
      const map = await t.anonymous().map.place(nearby(HALL));
      expect(map.places.map((p) => p.status)).toEqual(["verified"]);
    });

    it("Tempat Usulan Ditolak pada skor −3 dan hilang dari peta", async () => {
      const id = await placeProposal();
      const give = () => t.user().confirmation.give({ kind: "place", id, value: "incorrect" });

      await give();
      await give();
      expect(await give()).toMatchObject({ status: "rejected" });

      await expect(t.anonymous().place.detail({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await t.anonymous().map.place(nearby(HALL))).places).toEqual([]);
    });

    it("pengusul tidak bisa mengonfirmasi Tempat usulannya sendiri", async () => {
      const proposer = t.user();
      const id = await placeProposal(proposer);

      await expect(
        proposer.confirmation.give({ kind: "place", id, value: "correct" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });

  describe("batas Usulan harian", () => {
    it("Usulan Tempat ikut dihitung dalam batas harian", async () => {
      const newAccount = t.user({ createdAt: new Date("2026-12-15T12:00:00+07:00") });
      for (let i = 0; i < 5; i++) {
        await placeProposal(newAccount, north(HALL, i * 200), `Aula ${i}`);
      }

      expect(await newAccount.proposal.quota()).toMatchObject({ limit: 5, used: 5, remaining: 0 });
      await expect(placeProposal(newAccount, north(HALL, 2000), "Aula Baru")).rejects.toMatchObject(
        {
          code: "TOO_MANY_REQUESTS",
          message: "Akun baru dibatasi 5 Usulan per hari. Coba lagi besok.",
        },
      );
    });

    it("jawaban duplikat tidak memakai jatah", async () => {
      await seedInHall("Aula Serbaguna");
      const user = t.user();

      const result = await user.place.propose({
        kind: "building",
        name: "Aula Serbaguna",
        location: HALL,
      });

      expect(result.result).toBe("duplicate");
      expect(await user.proposal.quota()).toMatchObject({ used: 0 });
    });
  });

  it("pengusul bisa langsung mengusulkan Kajian di Tempat Usulan miliknya", async () => {
    const proposer = t.user();
    const placeId = await placeProposal(proposer);

    const result = await proposer.lecture.propose({
      placeId,
      title: "Kajian Remaja",
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [],
    });

    expect(result.result).toBe("created");
    const detail = await t.anonymous().place.detail({ id: placeId });
    expect(detail.lectures.map((k) => [k.title, k.status])).toEqual([
      ["Kajian Remaja", "proposed"],
    ]);
  });

  describe("antrean Admin", () => {
    it("Usulan Tempat muncul di antrean dengan patokan, koordinat, skor Konfirmasi dan pengusul", async () => {
      const proposer = t.user({ displayName: "Fulan" });
      const result = await proposer.place.propose({
        kind: "building",
        name: "Aula Serbaguna RW 05",
        landmark: "Belakang pos ronda",
        location: HALL,
      });
      const id = result.result === "created" ? result.place.id : "";
      await t.user().confirmation.give({ kind: "place", id, value: "correct" });
      const me = (await proposer.profile.me())!;
      const admin = t.admin();

      expect(await admin.admin.queue.list({ kind: "place" })).toEqual([
        {
          id,
          title: "Aula Serbaguna RW 05",
          subtitle: "Gedung",
          details: [
            { label: "Patokan", value: "Belakang pos ronda" },
            { label: "Koordinat", value: "-6.170200, 106.831300" },
            { label: "Zona waktu", value: "WIB" },
          ],
          link: { label: "Lihat Tempat", href: `/tempat/${id}` },
          proposer: { id: me.id, displayName: "Fulan", verified: 0, rejected: 0 },
          confirmation: { correct: 1, incorrect: 0 },
          createdAt: "2026-12-15T12:00:00.000Z",
        },
      ]);
      expect(await admin.admin.queue.summary()).toContainEqual({
        kind: "place",
        label: "Tempat",
        count: 1,
      });
    });

    it("Tempat Terverifikasi (misal hasil impor OSM) tidak masuk antrean", async () => {
      await seedInHall("Masjid Al-Ikhlas");

      expect(await t.admin().admin.queue.list({ kind: "place" })).toEqual([]);
    });

    it("Admin menyetujui Usulan Tempat: Terverifikasi dan keluar dari antrean", async () => {
      const id = await placeProposal();
      const admin = t.admin();

      expect(await admin.admin.queue.decide({ kind: "place", id, decision: "approve" })).toEqual({
        status: "verified",
      });

      expect((await t.anonymous().place.detail({ id })).status).toBe("verified");
      expect(await admin.admin.queue.list({ kind: "place" })).toEqual([]);
      await expect(
        admin.admin.queue.decide({ kind: "place", id, decision: "reject" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("Admin menolak Usulan Tempat: hilang dari publik dan dihitung untuk Ditahan", async () => {
      const proposer = t.user();
      const remaining = await placeProposal(proposer, north(HALL, 1000), "Aula Sisa");
      const admin = t.admin();
      for (let i = 0; i < 3; i++) {
        const id = await placeProposal(proposer, north(HALL, i * 200), `Aula ${i}`);
        await admin.admin.queue.decide({ kind: "place", id, decision: "reject" });
        await expect(t.anonymous().place.detail({ id })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }

      // Tiga Ditolak: akun Ditahan, Usulan Tempat sisanya ikut tersembunyi.
      await expect(t.anonymous().place.detail({ id: remaining })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await admin.admin.queue.list({ kind: "place" })).toEqual([]);
    });
  });
});

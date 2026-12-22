import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.

/** A hall in Central Jakarta; the other points in this file are measured from here. */
const HALL = { lat: -6.1702, lng: 106.8313 };

/** Moves a point north by some metres (1° latitude ≈ 111.32 km). */
const north = (point: { lat: number; lng: number }, meter: number) => ({
  ...point,
  lat: point.lat + meter / 111_320,
});

/** A map box around a point, close enough for pins without clusters. */
const nearby = (point: { lat: number; lng: number }) => ({
  bounds: {
    west: point.lng - 0.01,
    south: point.lat - 0.01,
    east: point.lng + 0.01,
    north: point.lat + 0.01,
  },
  zoom: 16,
});

describe("place.propose", () => {
  const t = useSeam1();

  const seedInHall = (name: string) =>
    seedPlace(t.db, { name, location: { x: HALL.lng, y: HALL.lat } });

  it("a Proposed Place is stored with coordinates, kind, landmark and time zone, then shows as Proposed on the map", async () => {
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

    const map = await t.anonymous().map.places(nearby(HALL));
    expect(map.places.map((p) => [p.id, p.status])).toEqual([[id, "proposed"]]);
  });

  it("the time zone is derived from the pin's coordinates", async () => {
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

  it("a pin outside Indonesia is rejected", async () => {
    await expect(
      t.user().place.propose({
        kind: "mosque",
        name: "Masjid Sultan",
        location: { lat: 1.3022, lng: 103.8591 }, // Singapore
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Titik ini di luar wilayah Indonesia",
    });
  });

  it("anonymous visitors must sign in first", async () => {
    await expect(
      t.anonymous().place.propose({ kind: "building", name: "Aula", location: HALL }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  describe("duplicate check (50 m radius, similar name)", () => {
    it("a similarly named Place within 50 m is offered, and nothing is stored", async () => {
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
      const map = await t.anonymous().map.places(nearby(HALL));
      expect(map.places.map((p) => p.id)).toEqual([exists.id]);
    });

    it("a slightly differently spelled name still counts as similar", async () => {
      const exists = await seedInHall("Musholla Nurul Huda");

      const check = await t.user().place.checkDuplicates({
        name: "Mushola Nurul Hudaa",
        location: north(HALL, 10),
      });

      expect(check.map((m) => m.id)).toEqual([exists.id]);
    });

    it("a similar name more than 50 m away is not a duplicate", async () => {
      await seedInHall("Masjid Al-Ikhlas");

      const check = await t.user().place.checkDuplicates({
        name: "Masjid Al-Ikhlas",
        location: north(HALL, 80),
      });

      expect(check).toEqual([]);
    });

    it("another nearby Place with a different name is not a duplicate", async () => {
      await seedInHall("Masjid Al-Ikhlas");
      await seedInHall("Masjid Nurul Iman");

      const check = await t.user().place.checkDuplicates({
        name: "Masjid Baitul Makmur",
        location: north(HALL, 5),
      });

      expect(check).toEqual([]);
    });

    it("Rejected Places are not offered", async () => {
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

    it('"Bukan, ini Tempat lain" still stores the Proposal', async () => {
      const exists = await seedInHall("Gedung Dakwah");

      const result = await t.user().place.propose({
        kind: "building",
        name: "Gedung Dakwah Lantai 2",
        location: north(HALL, 5),
        notDuplicate: true,
      });

      expect(result.result).toBe("created");
      const map = await t.anonymous().map.places(nearby(HALL));
      expect(map.places).toHaveLength(2);
      expect(map.places.map((p) => p.id)).toContain(exists.id);
    });
  });

  /** A new Proposed Place by `proposer`, at point `location`. */
  async function placeProposal(proposer = t.user(), location = HALL, name = "Aula Serbaguna") {
    const result = await proposer.place.propose({ kind: "building", name, location });
    if (result.result !== "created") throw new Error("duplicate");
    return result.place.id;
  }

  describe("Confirmation", () => {
    it("a Proposed Place becomes Verified at the third correct Confirmation", async () => {
      const id = await placeProposal();
      const give = () =>
        t.user().confirmation.give({ kind: "place", id, value: "correct", revision: 0 });

      await give();
      expect(await give()).toMatchObject({ status: "proposed", correct: 2 });
      expect(await give()).toMatchObject({ status: "verified", correct: 3 });

      expect((await t.anonymous().place.detail({ id })).status).toBe("verified");
      const map = await t.anonymous().map.places(nearby(HALL));
      expect(map.places.map((p) => p.status)).toEqual(["verified"]);
    });

    it("a Proposed Place is Rejected at score −3 and disappears from the map", async () => {
      const id = await placeProposal();
      const give = () =>
        t.user().confirmation.give({ kind: "place", id, value: "incorrect", revision: 0 });

      await give();
      await give();
      expect(await give()).toMatchObject({ status: "rejected" });

      await expect(t.anonymous().place.detail({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await t.anonymous().map.places(nearby(HALL))).places).toEqual([]);
    });

    it("the proposer cannot confirm their own Proposed Place", async () => {
      const proposer = t.user();
      const id = await placeProposal(proposer);

      await expect(
        proposer.confirmation.give({ kind: "place", id, value: "correct", revision: 0 }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });

  describe("daily Proposal limit", () => {
    it("Proposed Places count towards the daily limit", async () => {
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

    it("a duplicate answer does not use up the quota", async () => {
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

  it("the proposer can immediately propose a Lecture at their own Proposed Place", async () => {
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
    expect(detail.lectures.map((lecture) => [lecture.title, lecture.status])).toEqual([
      ["Kajian Remaja", "proposed"],
    ]);
  });

  describe("Admin queue", () => {
    it("a Proposed Place appears in the queue with landmark, coordinates, Confirmation score and proposer", async () => {
      const proposer = t.user({ displayName: "Fulan" });
      const result = await proposer.place.propose({
        kind: "building",
        name: "Aula Serbaguna RW 05",
        landmark: "Belakang pos ronda",
        location: HALL,
      });
      const id = result.result === "created" ? result.place.id : "";
      await t.user().confirmation.give({ kind: "place", id, value: "correct", revision: 0 });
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
          revision: 0,
          createdAt: "2026-12-15T12:00:00.000Z",
        },
      ]);
      expect(await admin.admin.queue.summary()).toContainEqual({
        kind: "place",
        label: "Tempat",
        count: 1,
      });
    });

    it("Verified Places (e.g. from an OSM import) do not enter the queue", async () => {
      await seedInHall("Masjid Al-Ikhlas");

      expect(await t.admin().admin.queue.list({ kind: "place" })).toEqual([]);
    });

    it("an Admin approves a Proposed Place: Verified and out of the queue", async () => {
      const id = await placeProposal();
      const admin = t.admin();

      expect(
        await admin.admin.queue.decide({ kind: "place", id, decision: "approve", revision: 0 }),
      ).toEqual({
        status: "verified",
      });

      expect((await t.anonymous().place.detail({ id })).status).toBe("verified");
      expect(await admin.admin.queue.list({ kind: "place" })).toEqual([]);
      await expect(
        admin.admin.queue.decide({ kind: "place", id, decision: "reject", revision: 0 }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("an Admin rejects a Proposed Place: gone from public and counted towards On Hold", async () => {
      const proposer = t.user();
      const remaining = await placeProposal(proposer, north(HALL, 1000), "Aula Sisa");
      const admin = t.admin();
      for (let i = 0; i < 3; i++) {
        const id = await placeProposal(proposer, north(HALL, i * 200), `Aula ${i}`);
        await admin.admin.queue.decide({ kind: "place", id, decision: "reject", revision: 0 });
        await expect(t.anonymous().place.detail({ id })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }

      // Three Rejected: the account goes On Hold, its remaining Proposed Places are hidden too.
      await expect(t.anonymous().place.detail({ id: remaining })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await admin.admin.queue.list({ kind: "place" })).toEqual([]);
    });
  });
});

import { places } from "@workspace/db";
import type { Pattern } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture } from "./support/seed.ts";

type NewPlace = typeof places.$inferInsert;

/** There is no propose procedure for Places yet, so Places are seeded directly. */
function seedPlace(t: ReturnType<typeof useSeam1>, ...list: Partial<NewPlace>[]) {
  return t.db
    .insert(places)
    .values(
      list.map((d, i) => ({
        kind: "mosque" as const,
        name: `Masjid ${i + 1}`,
        location: { x: 106.8, y: -6.2 },
        timeZone: "WIB" as const,
        status: "verified" as const,
        ...d,
      })),
    )
    .returning({ id: places.id, name: places.name });
}

const oneOff = (date: string) => ({ kind: "one_off", date }) as const;

// Around Central Jakarta.
const CENTRAL_JAKARTA = { west: 106.8, south: -6.2, east: 106.85, north: -6.15 };

describe("map.places", () => {
  const t = useSeam1();

  it("only returns Places inside the bounding box", async () => {
    await seedPlace(
      t,
      { name: "Masjid Istiqlal", location: { x: 106.8313, y: -6.1702 }, address: "Jakarta Pusat" },
      { name: "Masjid Raya Bogor", location: { x: 106.7972, y: -6.5944 } },
    );

    const result = await t.anonymous().map.places({ bounds: CENTRAL_JAKARTA, zoom: 15 });

    expect(result.clusters).toEqual([]);
    expect(result.places).toEqual([
      {
        id: expect.any(String),
        kind: "mosque",
        name: "Masjid Istiqlal",
        address: "Jakarta Pusat",
        location: { lng: 106.8313, lat: -6.1702 },
        status: "verified",
        hasLecture: false,
      },
    ]);
  });

  it("shows Proposed Places with their status and hides Rejected Places", async () => {
    await seedPlace(
      t,
      { name: "Masjid Cut Meutia", location: { x: 106.8317, y: -6.1868 }, status: "verified" },
      { name: "Aula Kajian Menteng", location: { x: 106.8325, y: -6.19 }, status: "proposed" },
      { name: "Masjid Palsu", location: { x: 106.83, y: -6.18 }, status: "rejected" },
    );

    const result = await t.anonymous().map.places({ bounds: CENTRAL_JAKARTA, zoom: 15 });

    expect(result.places.map(({ name, status }) => ({ name, status }))).toEqual(
      expect.arrayContaining([
        { name: "Masjid Cut Meutia", status: "verified" },
        { name: "Aula Kajian Menteng", status: "proposed" },
      ]),
    );
    expect(result.places).toHaveLength(2);
  });

  it("flags Places with an active Lecture so their pin stands out", async () => {
    const [recurring, upcomingOneOff, pastOneOff, rejected, discontinue, empty] = await seedPlace(
      t,
      { name: "Rutin", location: { x: 106.81, y: -6.16 } },
      { name: "Sekali nanti", location: { x: 106.82, y: -6.16 } },
      { name: "Sekali lewat", location: { x: 106.83, y: -6.16 } },
      { name: "Hanya Ditolak", location: { x: 106.84, y: -6.16 } },
      { name: "Hanya Berhenti", location: { x: 106.81, y: -6.17 } },
      { name: "Tanpa Kajian", location: { x: 106.82, y: -6.17 } },
    );
    await seedLecture(t.db, { placeId: recurring!.id, status: "proposed" });
    await seedLecture(t.db, { placeId: upcomingOneOff!.id, pattern: oneOff("2026-12-15") });
    await seedLecture(t.db, { placeId: pastOneOff!.id, pattern: oneOff("2026-12-14") });
    await seedLecture(t.db, { placeId: rejected!.id, status: "rejected" });
    await seedLecture(t.db, { placeId: discontinue!.id, status: "discontinued" });
    void empty;

    const result = await t.anonymous().map.places({ bounds: CENTRAL_JAKARTA, zoom: 15 });

    const hasLecture = Object.fromEntries(result.places.map((p) => [p.name, p.hasLecture]));
    expect(hasLecture).toEqual({
      Rutin: true,
      "Sekali nanti": true,
      "Sekali lewat": false,
      "Hanya Ditolak": false,
      "Hanya Berhenti": false,
      "Tanpa Kajian": false,
    });
  });

  it("the verified-only filter hides Places and Lectures that are still Proposed", async () => {
    const [verified, proposedOnly, proposedPlace] = await seedPlace(
      t,
      { name: "Kajian Terverifikasi", location: { x: 106.81, y: -6.16 } },
      { name: "Kajian Usulan saja", location: { x: 106.82, y: -6.16 } },
      { name: "Tempat Usulan", location: { x: 106.83, y: -6.16 }, status: "proposed" },
    );
    await seedLecture(t.db, { placeId: verified!.id });
    await seedLecture(t.db, { placeId: proposedOnly!.id, status: "proposed" });
    await seedLecture(t.db, { placeId: proposedPlace!.id });

    const result = await t.anonymous().map.places({
      bounds: CENTRAL_JAKARTA,
      zoom: 15,
      filter: { verifiedOnly: true },
    });

    expect(Object.fromEntries(result.places.map((p) => [p.name, p.hasLecture]))).toEqual({
      "Kajian Terverifikasi": true,
      "Kajian Usulan saja": false,
    });
    const cluster = await t.anonymous().map.places({
      bounds: CENTRAL_JAKARTA,
      zoom: 5,
      filter: { verifiedOnly: true },
    });
    expect(cluster.clusters.map((c) => c.count)).toEqual([2]);
  });

  it("the Today, Women only, Evening and Live chips decide which pins stand out", async () => {
    // Default test clock: Tuesday 2026-12-15 19:00 WIB.
    const [tuesdayNight, wednesdayMorning, womenOnly, live, empty] = await seedPlace(
      t,
      { name: "Selasa malam", location: { x: 106.81, y: -6.16 } },
      { name: "Rabu pagi", location: { x: 106.82, y: -6.16 } },
      { name: "Muslimah", location: { x: 106.83, y: -6.16 } },
      { name: "Live", location: { x: 106.84, y: -6.16 } },
      { name: "Tanpa Kajian", location: { x: 106.81, y: -6.17 } },
    );
    const tuesday: Pattern = { kind: "weekly", days: ["tuesday"] };
    await seedLecture(t.db, {
      placeId: tuesdayNight!.id,
      pattern: tuesday,
      timing: { kind: "fixed", time: "19:30" },
    });
    await seedLecture(t.db, {
      placeId: wednesdayMorning!.id,
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "fixed", time: "08:00" },
    });
    await seedLecture(t.db, {
      placeId: womenOnly!.id,
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "09:00" },
      audience: "women",
    });
    await seedLecture(t.db, {
      placeId: live!.id,
      pattern: { kind: "weekly", days: ["friday"] },
      timing: { kind: "fixed", time: "20:00" },
      livestreamUrl: "https://youtu.be/x",
    });
    void empty;

    const prominent = async (filter: object) =>
      (await t.anonymous().map.places({ bounds: CENTRAL_JAKARTA, zoom: 15, filter })).places
        .filter((p) => p.hasLecture)
        .map((p) => p.name)
        .toSorted();

    // No chip: every Place with an active Lecture.
    expect(await prominent({})).toEqual(["Live", "Muslimah", "Rabu pagi", "Selasa malam"]);
    expect(await prominent({ today: true })).toEqual(["Selasa malam"]);
    // Without "Today", the other chips apply to the next seven days.
    expect(await prominent({ timings: ["evening"] })).toEqual(["Live", "Selasa malam"]);
    expect(await prominent({ timings: ["morning"] })).toEqual(["Muslimah", "Rabu pagi"]);
    expect(await prominent({ womenOnly: true })).toEqual(["Muslimah"]);
    expect(await prominent({ hasLivestream: true })).toEqual(["Live"]);
    expect(await prominent({ today: true, hasLivestream: true })).toEqual([]);
    // Places without a matching Lecture are still shown, just not prominent.
    expect(
      (
        await t
          .anonymous()
          .map.places({ bounds: CENTRAL_JAKARTA, zoom: 15, filter: { today: true } })
      ).places,
    ).toHaveLength(5);
  });

  it("rejects inverted map bounds with BAD_REQUEST", async () => {
    await expect(
      t.anonymous().map.places({
        bounds: { west: 106.85, south: -6.2, east: 106.8, north: -6.15 },
        zoom: 15,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  describe("clustering at low zoom", () => {
    // Jabodetabek
    const JABODETABEK = { west: 106.5, south: -6.7, east: 107.1, north: -6.0 };
    // Three Places a few hundred metres apart around Istiqlal, one far away in Bogor.
    const NEAR_ISTIQLAL = [
      { name: "Masjid Istiqlal", location: { x: 106.8313, y: -6.1702 } },
      { name: "Musholla Pasar Baru", location: { x: 106.8345, y: -6.1665 } },
      { name: "Masjid Al-Azhar Gambir", location: { x: 106.828, y: -6.174 } },
    ];
    const BOGOR = { name: "Masjid Raya Bogor", location: { x: 106.7972, y: -6.5944 } };

    it("merges nearby Places into a numbered cluster", async () => {
      await seedPlace(t, ...NEAR_ISTIQLAL, BOGOR);

      const result = await t.anonymous().map.places({ bounds: JABODETABEK, zoom: 10 });

      expect(result.clusters).toHaveLength(1);
      const [cluster] = result.clusters;
      expect(cluster?.count).toBe(3);
      expect(cluster?.location.lng).toBeCloseTo(106.831, 2);
      expect(cluster?.location.lat).toBeCloseTo(-6.17, 2);
      // An isolated Place is still shown as a pin.
      expect(result.places.map((x) => x.name)).toEqual(["Masjid Raya Bogor"]);
    });

    it("counts the Places with an active Lecture in a cluster", async () => {
      const [istiqlal, pasarBaru] = await seedPlace(t, ...NEAR_ISTIQLAL, BOGOR);
      await seedLecture(t.db, { placeId: istiqlal!.id });
      await seedLecture(t.db, { placeId: istiqlal!.id, title: "Kajian kedua" });
      await seedLecture(t.db, { placeId: pasarBaru!.id, pattern: oneOff("2026-12-14") });

      const result = await t.anonymous().map.places({ bounds: JABODETABEK, zoom: 10 });

      expect(result.clusters).toMatchObject([{ count: 3, withLecture: 1 }]);
    });

    it("counts only the Places matching the active chips in a cluster", async () => {
      // Default test clock: Tuesday 2026-12-15 19:00 WIB.
      const [istiqlal, pasarBaru, gambir] = await seedPlace(t, ...NEAR_ISTIQLAL);
      await seedLecture(t.db, {
        placeId: istiqlal!.id,
        pattern: { kind: "weekly", days: ["tuesday"] },
      });
      await seedLecture(t.db, {
        placeId: pasarBaru!.id,
        pattern: { kind: "weekly", days: ["tuesday"] },
        audience: "women",
      });
      await seedLecture(t.db, {
        placeId: gambir!.id,
        pattern: { kind: "weekly", days: ["thursday"] },
        audience: "women",
        status: "proposed",
      });

      const withLecture = async (filter: object) =>
        (await t.anonymous().map.places({ bounds: JABODETABEK, zoom: 10, filter })).clusters.map(
          (c) => [c.withLecture, c.count],
        );

      expect(await withLecture({})).toEqual([[3, 3]]);
      expect(await withLecture({ today: true })).toEqual([[2, 3]]);
      expect(await withLecture({ womenOnly: true })).toEqual([[2, 3]]);
      expect(await withLecture({ today: true, womenOnly: true })).toEqual([[1, 3]]);
      expect(await withLecture({ womenOnly: true, verifiedOnly: true })).toEqual([[1, 3]]);
      expect(await withLecture({ hasLivestream: true })).toEqual([[0, 3]]);
    });

    it("puts a cluster at the centre of its Places with a matching Lecture", async () => {
      const [, pasarBaru, gambir] = await seedPlace(t, ...NEAR_ISTIQLAL);
      await seedLecture(t.db, { placeId: pasarBaru!.id, audience: "women" });
      await seedLecture(t.db, { placeId: gambir!.id });

      const location = async (filter: object) => {
        const result = await t.anonymous().map.places({ bounds: JABODETABEK, zoom: 10, filter });
        expect(result.clusters).toHaveLength(1);
        return result.clusters[0]!.location;
      };

      // Halfway between Pasar Baru and Gambir.
      const both = await location({});
      expect(both.lng).toBeCloseTo(106.83125, 6);
      expect(both.lat).toBeCloseTo(-6.17025, 6);
      // A chip that leaves one matching Place moves the cluster onto it.
      const women = await location({ womenOnly: true });
      expect(women.lng).toBeCloseTo(106.8345, 6);
      expect(women.lat).toBeCloseTo(-6.1665, 6);
      // Without a match, the centre of all its Places.
      const live = await location({ hasLivestream: true });
      expect(live.lng).toBeCloseTo(106.831, 2);
      expect(live.lat).toBeCloseTo(-6.17, 2);
    });

    it("keeps clusters small on screen when Places form an unbroken chain", async () => {
      // 2.2 km apart in every direction, all over Jabodetabek; at zoom 10 that is about 29 px.
      const rows = Array.from({ length: 30 }, (_, row) => -6.65 + row * 0.02);
      const chain = rows.flatMap((y) =>
        Array.from({ length: 28 }, (_, column) => ({ location: { x: 106.53 + column * 0.02, y } })),
      );
      const seeded = await seedPlace(t, ...chain);
      const corners = [seeded.at(0)!, seeded.at(-1)!];
      for (const { id } of corners) await seedLecture(t.db, { placeId: id });

      const { clusters, places: pins } = await t
        .anonymous()
        .map.places({ bounds: JABODETABEK, zoom: 10 });

      const matching = clusters.filter((cluster) => cluster.withLecture > 0);
      expect(matching.map((cluster) => cluster.withLecture)).toEqual([1, 1]);
      // Each one is on its own Lecture's Place, not midway between the two.
      expect(matching.map((cluster) => cluster.location.lng.toFixed(2)).toSorted()).toEqual([
        "106.53",
        "107.07",
      ]);
      expect(clusters.length).toBeGreaterThan(30);
      const total = clusters.reduce((sum, cluster) => sum + cluster.count, 0);
      expect(total + pins.length).toBe(chain.length);
    });

    it("splits a cluster into pins when zoomed in", async () => {
      await seedPlace(t, ...NEAR_ISTIQLAL, BOGOR);

      const result = await t.anonymous().map.places({ bounds: JABODETABEK, zoom: 16 });

      expect(result.clusters).toEqual([]);
      expect(result.places).toHaveLength(4);
    });

    it("does not count Rejected Places in a cluster", async () => {
      await seedPlace(t, ...NEAR_ISTIQLAL, {
        name: "Masjid Palsu",
        location: { x: 106.832, y: -6.171 },
        status: "rejected",
      });

      const result = await t.anonymous().map.places({ bounds: JABODETABEK, zoom: 10 });

      expect(result.clusters.map((c) => c.count)).toEqual([3]);
    });
  });
});

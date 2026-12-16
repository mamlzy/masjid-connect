import type { Pattern } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.
// Visible area: around Central Jakarta.
const CENTRAL_JAKARTA = { west: 106.8, south: -6.2, east: 106.85, north: -6.15 };
const IN_AREA = { x: 106.8313, y: -6.1702 };
const OUTSIDE = { x: 106.7972, y: -6.5944 }; // Bogor
const tuesday: Pattern = { kind: "weekly", days: ["tuesday"] };
const wednesday: Pattern = { kind: "weekly", days: ["wednesday"] };
const occurrenceTitle = (result: { occurrences: { lecture: { title: string } }[] }) =>
  result.occurrences.map((occurrence) => occurrence.lecture.title);

describe("occurrence.inArea: Map bottom sheet", () => {
  const t = useSeam1();

  it("counts and lists today's Occurrences in the visible area, ordered by time", async () => {
    const istiqlal = await seedPlace(t.db, { name: "Masjid Istiqlal", location: IN_AREA });
    const bogor = await seedPlace(t.db, { name: "Masjid Raya Bogor", location: OUTSIDE });
    await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Fiqih",
      pattern: tuesday,
      timing: { kind: "fixed", time: "20:00" },
    });
    await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Tafsir",
      pattern: tuesday,
      timing: { kind: "fixed", time: "19:30" },
    });
    await seedLecture(t.db, { placeId: istiqlal.id, title: "Hari lain", pattern: wednesday });
    await seedLecture(t.db, { placeId: bogor.id, title: "Di luar area", pattern: tuesday });

    const result = await t.anonymous().occurrence.inArea({ bounds: CENTRAL_JAKARTA });

    expect(result.from).toBe("2026-12-15");
    expect(result.until).toBe("2026-12-15");
    expect(result.count).toBe(2);
    expect(occurrenceTitle(result)).toEqual(["Tafsir", "Fiqih"]);
    expect(result.occurrences[0]).toMatchObject({
      occurrence: { date: "2026-12-15", startTime: "19:30" },
      place: { id: istiqlal.id, name: "Masjid Istiqlal", status: "verified" },
    });
  });

  it("applies the filter chips: women only, evening, live, verified only", async () => {
    const place = await seedPlace(t.db, { location: IN_AREA });
    const lecture = (title: string, data: Partial<Parameters<typeof seedLecture>[1]>) =>
      seedLecture(t.db, { placeId: place.id, title, pattern: tuesday, ...data });
    await lecture("Umum pagi", { timing: { kind: "fixed", time: "08:00" } });
    await lecture("Muslimah malam", {
      audience: "women",
      timing: { kind: "fixed", time: "19:30" },
    });
    await lecture("Live malam", {
      livestreamUrl: "https://youtu.be/x",
      timing: { kind: "fixed", time: "20:00" },
    });
    await lecture("Usulan malam", { status: "proposed", timing: { kind: "fixed", time: "20:30" } });

    const search = (filter: object) =>
      t.anonymous().occurrence.inArea({ bounds: CENTRAL_JAKARTA, filter }).then(occurrenceTitle);

    expect(await search({ womenOnly: true })).toEqual(["Muslimah malam"]);
    expect(await search({ timings: ["evening"] })).toEqual([
      "Muslimah malam",
      "Live malam",
      "Usulan malam",
    ]);
    expect(await search({ hasLivestream: true })).toEqual(["Live malam"]);
    expect(await search({ verifiedOnly: true, timings: ["evening"] })).toEqual([
      "Muslimah malam",
      "Live malam",
    ]);
  });

  it("without the Today chip: Occurrences for the next seven days", async () => {
    const place = await seedPlace(t.db, { location: IN_AREA });
    await seedLecture(t.db, { placeId: place.id, title: "Rabu", pattern: wednesday });
    await seedLecture(t.db, { placeId: place.id, title: "Selasa", pattern: tuesday });

    const result = await t.anonymous().occurrence.inArea({ bounds: CENTRAL_JAKARTA, today: false });

    expect(result.from).toBe("2026-12-15");
    expect(result.until).toBe("2026-12-21");
    expect(
      result.occurrences.map((occurrence) => [
        occurrence.occurrence.date,
        occurrence.lecture.title,
      ]),
    ).toEqual([
      ["2026-12-15", "Selasa"],
      ["2026-12-16", "Rabu"],
    ]);
  });
});

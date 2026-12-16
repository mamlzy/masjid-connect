import type { InferRouterOutputs } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, pekan Senin 14 s.d. Ahad 20 Des.

type Week = InferRouterOutputs<AppRouter>["myLectures"]["week"];

/** Ringkasan timeline: tanggal -> [kelompok waktu, judul Kajian @ Tempat]. */
function compact(week: Week) {
  return Object.fromEntries(
    week.days
      .filter((h) => h.groups.length)
      .map((h) => [
        h.date,
        h.groups.flatMap((k) =>
          k.occurrences.map((s) => [k.timing, `${s.lecture.title} @ ${s.place.name}`]),
        ),
      ]),
  );
}

describe("kajianku.pekan: Sesi dari Pemateri dan Tempat yang diikuti", () => {
  const t = useSeam1();

  it("hanya berisi Sesi dari yang diikuti, per hari dan waktu sholat", async () => {
    const istiqlal = await seedPlace(t.db, { name: "Istiqlal" });
    const cutMeutia = await seedPlace(t.db, { name: "Cut Meutia" });
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan" });
    const other = await seedSpeaker(t.db, { name: "Rizal Maulana" });

    // Di Tempat yang diikuti: semua Sesi-nya ikut.
    await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Riyadhus Shalihin",
      pattern: { kind: "weekly", days: ["tuesday"] },
      timing: { kind: "after_prayer", prayer: "fajr" },
      speakers: [other.id],
    });
    await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["tuesday", "thursday"] },
      timing: { kind: "fixed", time: "19:30" },
    });
    // Pemateri yang diikuti di Tempat lain.
    await seedLecture(t.db, {
      placeId: cutMeutia.id,
      title: "Sirah Nabawiyah",
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
      speakers: [fauzan.id],
    });
    // Tidak diikuti sama sekali.
    await seedLecture(t.db, {
      placeId: cutMeutia.id,
      title: "Fiqih Muamalah",
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "after_prayer", prayer: "asr" },
      speakers: [other.id],
    });

    const aisyah = t.user();
    await aisyah.follow.add({ kind: "place", id: istiqlal.id });
    await aisyah.follow.add({ kind: "speaker", id: fauzan.id });

    const week = await aisyah.myLectures.week({});

    expect(week.today).toBe("2026-12-15");
    expect(week.days.map((h) => `${h.day} ${h.date}`)).toEqual([
      "monday 2026-12-14",
      "tuesday 2026-12-15",
      "wednesday 2026-12-16",
      "thursday 2026-12-17",
      "friday 2026-12-18",
      "saturday 2026-12-19",
      "sunday 2026-12-20",
    ]);
    expect(compact(week)).toEqual({
      "2026-12-15": [
        ["fajr", "Riyadhus Shalihin @ Istiqlal"],
        ["isha", "Tafsir Juz 'Amma @ Istiqlal"],
      ],
      "2026-12-16": [["maghrib", "Sirah Nabawiyah @ Cut Meutia"]],
      "2026-12-17": [["isha", "Tafsir Juz 'Amma @ Istiqlal"]],
    });
  });

  it("tanpa Ikuti apa pun, Kajianku kosong; Pengguna lain tidak memengaruhi", async () => {
    const istiqlal = await seedPlace(t.db, { name: "Istiqlal" });
    await seedLecture(t.db, { placeId: istiqlal.id });
    await t.user().follow.add({ kind: "place", id: istiqlal.id });

    const week = await t.user().myLectures.week({});

    expect(compact(week)).toEqual({});
  });

  it("Sesi pengganti oleh Pemateri yang diikuti ikut muncul", async () => {
    const place = await seedPlace(t.db, { name: "Al-Azhar" });
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan" });
    const other = await seedSpeaker(t.db, { name: "Rizal Maulana" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tadabbur Al-Kahfi",
      pattern: { kind: "weekly", days: ["friday", "saturday"] },
      timing: { kind: "fixed", time: "09:00" },
      speakers: [other.id],
    });
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-19",
      kind: "speaker_changed",
      speakerIds: [fauzan.id],
    });

    const aisyah = t.user();
    await aisyah.follow.add({ kind: "speaker", id: fauzan.id });
    const week = await aisyah.myLectures.week({});

    expect(compact(week)).toEqual({
      "2026-12-19": [["morning", "Tadabbur Al-Kahfi @ Al-Azhar"]],
    });
  });

  it("pekan lain bisa diminta lewat tanggal", async () => {
    const istiqlal = await seedPlace(t.db, { name: "Istiqlal" });
    await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Tabligh Akbar",
      pattern: { kind: "one_off", date: "2026-12-26" },
      timing: { kind: "fixed", time: "08:00" },
    });
    const aisyah = t.user();
    await aisyah.follow.add({ kind: "place", id: istiqlal.id });

    expect(compact(await aisyah.myLectures.week({}))).toEqual({});
    expect(compact(await aisyah.myLectures.week({ date: "2026-12-22" }))).toEqual({
      "2026-12-26": [["morning", "Tabligh Akbar @ Istiqlal"]],
    });
  });

  it("butuh login", async () => {
    await expect(t.anonymous().myLectures.week({})).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

import { lectures as lecturesTable, places as placesTable } from "@workspace/db";
import type { Pattern, LectureTiming } from "@workspace/schedule";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { fakeUser } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";
import { createTestUser } from "./support/test-user.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

describe("bagikan.kajian", () => {
  const t = useSeam1();

  it("mengembalikan Kajian, Tempat, Sesi mendatang, dan isi kartu preview", async () => {
    const place = await seedPlace(t.db, {
      name: "Masjid Raya Makassar",
      address: "Jl. Masjid Raya, Makassar",
      location: { x: 119.4221, y: -5.1365 },
      timeZone: "WITA",
    });
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const hasan = await seedSpeaker(t.db, { name: "Hasan Basri", honorific: null });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["thursday", "monday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [fauzan.id, hasan.id],
    });

    const result = await t.anonymous().share.lecture({ id: lecture.id });

    expect(result.lecture.id).toBe(lecture.id);
    expect(result.lecture.title).toBe("Tafsir Juz 'Amma");
    expect(result.place).toMatchObject({
      id: place.id,
      name: "Masjid Raya Makassar",
      address: "Jl. Masjid Raya, Makassar",
      timeZone: "WITA",
    });
    expect(result.today).toBe("2026-12-15");
    // Empat pekan ke depan dari hari ini (Tempat WITA): Kamis 17 s.d. Senin 11 Jan.
    expect(result.lecture.occurrences.map((s) => s.date)).toEqual([
      "2026-12-17",
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
      "2026-12-31",
      "2027-01-04",
      "2027-01-07",
      "2027-01-11",
    ]);
    expect(result.og.card).toEqual({
      label: "Kajian Rutin",
      title: "Tafsir Juz 'Amma",
      subtitle: "Ust. Ahmad Fauzan, Hasan Basri",
      lines: ["Setiap Senin & Kamis · 19:30 WITA"],
      place: "Masjid Raya Makassar",
      address: "Jl. Masjid Raya, Makassar",
      verified: true,
    });
    expect(result.og.title).toBe("Tafsir Juz 'Amma · Ust. Ahmad Fauzan, Hasan Basri");
    expect(result.og.description).toBe(
      "Setiap Senin & Kamis · 19:30 WITA · Masjid Raya Makassar, Jl. Masjid Raya, Makassar",
    );
    expect(result.og.version).toMatch(/^[0-9a-f]{16}$/);
  });

  it("versi kartu tetap selama datanya sama, dan berganti saat Kajian atau Tempat berubah", async () => {
    const place = await seedPlace(t.db, { name: "Masjid Al-Ikhlas" });
    const lecture = await seedLecture(t.db, { placeId: place.id, title: "Fiqih Shalat" });
    const version = async () => (await t.anonymous().share.lecture({ id: lecture.id })).og.version;

    const start = await version();
    // Hari berganti dan ada Perubahan per Sesi: kartu tetap sama.
    t.clock.advance(3 * 24 * 60 * 60_000);
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-22",
      kind: "cancelled",
    });
    expect(await version()).toBe(start);

    // Usulan Edit belum ada: ubah langsung lewat tabel (seperti setelah Terverifikasi).
    await t.db
      .update(lecturesTable)
      .set({ title: "Fiqih Thaharah" })
      .where(eq(lecturesTable.id, lecture.id));
    const afterTitle = await version();
    expect(afterTitle).not.toBe(start);

    await t.db
      .update(lecturesTable)
      .set({ timing: { kind: "after_prayer", prayer: "isha" } })
      .where(eq(lecturesTable.id, lecture.id));
    const afterTime = await version();
    expect(afterTime).not.toBe(afterTitle);

    await t.db
      .update(placesTable)
      .set({ name: "Masjid Jami' Al-Ikhlas" })
      .where(eq(placesTable.id, place.id));
    expect(await version()).not.toBe(afterTime);
  });

  it("versi berganti saat Pemateri Kajian berganti", async () => {
    const place = await seedPlace(t.db);
    const a = await seedSpeaker(t.db, { name: "Ahmad Fauzan" });
    const b = await seedSpeaker(t.db, { name: "Budi Santoso" });
    const one = await seedLecture(t.db, { placeId: place.id, speakers: [a.id] });
    const two = await seedLecture(t.db, { placeId: place.id, speakers: [b.id] });

    const og = async (id: string) => (await t.anonymous().share.lecture({ id })).og;
    expect((await og(one.id)).card.subtitle).toBe("Ust. Ahmad Fauzan");
    expect((await og(one.id)).version).not.toBe((await og(two.id)).version);
  });

  it.each<{
    pattern: Pattern;
    timing: LectureTiming;
    label: string;
    schedule: string;
    occurrences: string[];
  }>([
    {
      pattern: { kind: "monthly", day: "friday", weeksOfMonth: [3, 1] },
      timing: { kind: "fixed", time: "20:00" },
      label: "Kajian Rutin",
      schedule: "Jumat pekan ke-1 & ke-3 · 20:00 WIB",
      occurrences: ["2026-12-18", "2027-01-01"],
    },
    {
      pattern: { kind: "weekly", days: ["sunday", "wednesday", "monday"] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
      label: "Kajian Rutin",
      schedule: "Setiap Senin, Rabu & Ahad · Ba'da Maghrib",
      occurrences: ["2026-12-16", "2026-12-20", "2026-12-21"],
    },
    {
      // Sudah lewat: halaman tetap bisa dibuka dan menampilkan Sesi-nya.
      pattern: { kind: "one_off", date: "2026-12-05" },
      timing: { kind: "fixed", time: "09:00" },
      label: "Kajian",
      schedule: "Sabtu, 5 Desember 2026 · 09:00 WIB",
      occurrences: ["2026-12-05"],
    },
    {
      // Pekan ke-5 Ahad pertama setelah hari ini: 31 Januari.
      pattern: { kind: "monthly", day: "sunday", weeksOfMonth: [5] },
      timing: { kind: "fixed", time: "08:00" },
      label: "Kajian Rutin",
      schedule: "Ahad pekan ke-5 · 08:00 WIB",
      occurrences: ["2027-01-31"],
    },
  ])("kartu dan Sesi untuk $jadwal", async ({ pattern, timing, label, schedule, occurrences }) => {
    const place = await seedPlace(t.db, { name: "Aula Contoh", address: null });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Kajian",
      pattern,
      timing,
    });

    const result = await t.anonymous().share.lecture({ id: lecture.id });

    expect(result.og.card).toMatchObject({
      label,
      lines: [schedule],
      subtitle: null,
      address: null,
    });
    expect(result.og.description).toBe(`${schedule} · Aula Contoh`);
    expect(result.lecture.occurrences.map((s) => s.date).slice(0, occurrences.length)).toEqual(
      occurrences,
    );
  });

  it.each([
    { testCase: "Kajian Ditolak", lecture: { status: "rejected" }, place: {} },
    { testCase: "Kajian Berhenti", lecture: { status: "discontinued" }, place: {} },
    { testCase: "Tempat Ditolak", lecture: {}, place: { status: "rejected" } },
  ] as const)("$kasus tidak bisa dibagikan", async (k) => {
    const place = await seedPlace(t.db, k.place);
    const lecture = await seedLecture(t.db, { placeId: place.id, ...k.lecture });

    await expect(t.anonymous().share.lecture({ id: lecture.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("Kajian yang tidak ada: NOT_FOUND", async () => {
    await expect(
      t.anonymous().share.lecture({ id: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("bagikan.tempat", () => {
  const t = useSeam1();

  it("kartu Tempat memuat jadwal Kajian yang tampil, paling banyak tiga baris", async () => {
    const place = await seedPlace(t.db, {
      name: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma, Jakarta",
    });
    const lecture = (title: string, data: Omit<Parameters<typeof seedLecture>[1], "placeId">) =>
      seedLecture(t.db, { placeId: place.id, title, ...data });
    await lecture("Tafsir Juz 'Amma", { pattern: { kind: "weekly", days: ["tuesday"] } });
    await lecture("Bulughul Maram", {
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [2] },
      timing: { kind: "after_prayer", prayer: "fajr" },
      status: "proposed",
    });
    await lecture("Sirah Nabawiyah", { pattern: { kind: "weekly", days: ["thursday"] } });
    await lecture("Ditolak", { status: "rejected" });
    await lecture("Berhenti", { status: "discontinued" });
    await lecture("Sudah lewat", {
      pattern: { kind: "one_off", date: "2026-12-01" },
      timing: { kind: "fixed", time: "09:00" },
    });

    const { og } = await t.anonymous().share.place({ id: place.id });

    // Terverifikasi dulu, lalu menurut judul.
    expect(og.card).toEqual({
      label: "Masjid",
      title: "Masjid Istiqlal",
      subtitle: "Jl. Taman Wijaya Kusuma, Jakarta",
      lines: [
        "Sirah Nabawiyah · Setiap Kamis · 19:30 WIB",
        "Tafsir Juz 'Amma · Setiap Selasa · 19:30 WIB",
        "Bulughul Maram · Sabtu pekan ke-2 · Ba'da Subuh",
      ],
      place: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma, Jakarta",
      verified: true,
    });
    expect(og.title).toBe("Masjid Istiqlal · Jadwal kajian");
    expect(og.description).toBe("3 kajian · Jl. Taman Wijaya Kusuma, Jakarta");

    await lecture("Aqidah", {});
    const more = await t.anonymous().share.place({ id: place.id });
    expect(more.og.card.lines).toEqual([
      "Aqidah · Setiap Selasa · 19:30 WIB",
      "Sirah Nabawiyah · Setiap Kamis · 19:30 WIB",
      "+2 kajian lain",
    ]);
    expect(more.og.version).not.toBe(og.version);
  });

  it("Tempat tanpa Kajian tetap punya kartu", async () => {
    const place = await seedPlace(t.db, {
      kind: "musalla",
      name: "Musholla Al-Huda",
      status: "proposed",
    });

    const { og } = await t.anonymous().share.place({ id: place.id });

    expect(og.card).toMatchObject({ label: "Musholla", lines: [], verified: false });
    expect(og.description).toBe("Jadwal sholat dan kajian");
  });

  it("Tempat Ditolak: NOT_FOUND", async () => {
    const place = await seedPlace(t.db, { status: "rejected" });
    await expect(t.anonymous().share.place({ id: place.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("bagikan: Usulan akun Ditahan", () => {
  const t = useSeam1();

  it("Usulan Kajian atau Tempat milik akun Ditahan tidak bisa dibagikan dan tidak ada di kartu Tempat", async () => {
    const onHold = fakeUser({ onHold: true });
    await createTestUser(t.db, onHold);
    const onHoldProposal = { status: "proposed", proposerId: onHold.id } as const;

    const onHoldPlace = await seedPlace(t.db, onHoldProposal);
    const regularPlace = await seedPlace(t.db);
    const lectureAtOnHoldPlace = await seedLecture(t.db, { placeId: onHoldPlace.id });
    const onHoldLecture = await seedLecture(t.db, {
      placeId: regularPlace.id,
      title: "Kajian Ditahan",
      ...onHoldProposal,
    });
    await seedLecture(t.db, { placeId: regularPlace.id, title: "Kajian Biasa" });

    for (const id of [lectureAtOnHoldPlace.id, onHoldLecture.id]) {
      await expect(t.anonymous().share.lecture({ id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    }
    await expect(t.anonymous().share.place({ id: onHoldPlace.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const { og } = await t.anonymous().share.place({ id: regularPlace.id });
    expect(og.card.lines).toEqual(["Kajian Biasa · Setiap Selasa · 19:30 WIB"]);
  });
});

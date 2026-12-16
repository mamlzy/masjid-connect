import type { Pattern, LectureTiming } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { fakeUser } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedSpeaker, seedPlace } from "./support/seed.ts";
import { createTestUser } from "./support/test-user.ts";

const baseLecture: { title: string; pattern: Pattern; timing: LectureTiming } = {
  title: "Kajian Pekanan",
  pattern: { kind: "weekly", days: ["wednesday"] },
  timing: { kind: "fixed", time: "19:30" },
};

describe("lecture.propose: Speakers", () => {
  const t = useSeam1();

  it("uses existing Speakers and proposes new Speakers, in order", async () => {
    const place = await seedPlace(t.db);
    const exists = await seedSpeaker(t.db, {
      name: "Adi Hidayat",
      honorific: "Ustadz",
      aliases: ["UAH"],
    });

    await t.user().lecture.propose({
      ...baseLecture,
      placeId: place.id,
      speakers: [
        { new: { name: "Halimah Alaydrus", honorific: "Syaikhah", alias: ["Syaikhah Halimah"] } },
        { id: exists.id },
      ],
    });

    const detail = await t.anonymous().place.detail({ id: place.id });
    expect(detail.lectures[0]!.speakers).toEqual([
      {
        id: expect.any(String),
        name: "Halimah Alaydrus",
        honorific: "Syaikhah",
        gender: "female",
        status: "proposed",
      },
      {
        id: exists.id,
        name: "Adi Hidayat",
        honorific: "Ustadz",
        gender: "male",
        status: "proposed",
      },
    ]);
  });

  it.each([
    ["Ustadz", "male"],
    ["Syaikh", "male"],
    ["Kyai", "male"],
    ["Habib", "male"],
    ["KH.", "male"],
    ["Ustadzah", "female"],
    ["Syaikhah", "female"],
    ["Nyai", "female"],
    ["Ustadzah Dr.", "female"],
  ] as const)(
    "honorific %s implies gender %s, the gender field is ignored",
    async (honorific, gender) => {
      const place = await seedPlace(t.db);
      const other = gender === "male" ? "female" : "male";

      await t.user().lecture.propose({
        ...baseLecture,
        placeId: place.id,
        speakers: [{ new: { name: "Fulan", honorific, gender: other } }],
      });

      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(
        detail.speakers.map((speaker) => [speaker.honorific, speaker.gender, speaker.status]),
      ).toEqual([[honorific, gender, "proposed"]]);
    },
  );

  it.each([["Dr."], [undefined], ["Prof. Dr."]])(
    "a neutral honorific (%s) requires a gender",
    async (honorific) => {
      const place = await seedPlace(t.db);
      const user = t.user();

      await expect(
        user.lecture.propose({
          ...baseLecture,
          placeId: place.id,
          speakers: [{ new: { name: "Fulan", honorific } }],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Pilih gender untuk Fulan" });

      await user.lecture.propose({
        ...baseLecture,
        placeId: place.id,
        speakers: [{ new: { name: "Fulan", honorific, gender: "female" } }],
      });
      const detail = await t.anonymous().place.detail({ id: place.id });
      expect(detail.speakers.map((speaker) => speaker.gender)).toEqual(["female"]);
    },
  );

  it("rejects an unknown Speaker", async () => {
    const place = await seedPlace(t.db);
    await expect(
      t.user().lecture.propose({
        ...baseLecture,
        placeId: place.id,
        speakers: [{ id: "00000000-0000-4000-8000-000000000000" }],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Pemateri tidak ditemukan" });
  });
});

describe("speaker.search", () => {
  const t = useSeam1();

  it("finds Speakers by name or alias, without merged ones", async () => {
    const uah = await seedSpeaker(t.db, {
      name: "Adi Hidayat",
      honorific: "Ustadz",
      aliases: ["UAH", "Ustadz Adi"],
    });
    await seedSpeaker(t.db, { name: "Abdul Somad", honorific: "Ustadz", aliases: ["UAS"] });
    await seedSpeaker(t.db, { name: "Adi Hidayat Lc", mergedIntoId: uah.id });

    const summarizeUah = {
      id: uah.id,
      name: "Adi Hidayat",
      honorific: "Ustadz",
      gender: "male",
      status: "proposed",
      alias: ["UAH", "Ustadz Adi"],
    };
    expect(await t.anonymous().speaker.search({ q: "uah" })).toEqual([summarizeUah]);
    expect(await t.anonymous().speaker.search({ q: "hidayat" })).toEqual([summarizeUah]);
    expect(
      (await t.anonymous().speaker.search({ q: "somad" })).map((speaker) => speaker.name),
    ).toEqual(["Abdul Somad"]);
    expect(await t.anonymous().speaker.search({ q: "zzz" })).toEqual([]);
  });

  it("tolerates typos and hides Proposals from On Hold accounts", async () => {
    await seedSpeaker(t.db, { name: "Khalid Basalamah", honorific: "Ustadz" });
    const onHold = fakeUser({ onHold: true });
    await createTestUser(t.db, onHold);
    await seedSpeaker(t.db, { name: "Khalid Palsu", proposerId: onHold.id });

    expect(
      (await t.anonymous().speaker.search({ q: "basalamh" })).map((speaker) => speaker.name),
    ).toEqual(["Khalid Basalamah"]);
    expect(
      (await t.anonymous().speaker.search({ q: "khalid" })).map((speaker) => speaker.name),
    ).toEqual(["Khalid Basalamah"]);
  });

  it("a new Speaker from a Proposed Lecture is searchable by alias right away", async () => {
    const place = await seedPlace(t.db);
    await t.user().lecture.propose({
      ...baseLecture,
      placeId: place.id,
      speakers: [{ new: { name: "Khalid Basalamah", honorific: "Ustadz", alias: ["UKB"] } }],
    });

    expect(await t.anonymous().speaker.search({ q: "ukb" })).toMatchObject([
      { name: "Khalid Basalamah", gender: "male", status: "proposed" },
    ]);
  });
});

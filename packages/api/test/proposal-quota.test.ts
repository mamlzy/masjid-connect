import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.

const TIME = 60 * 60_000;

/** The `i`-th Proposed One-off Lecture, each on a different date so none counts as a duplicate. */
function nthLecture(
  placeId: string,
  i: number,
  speakers: { new: { name: string; honorific: string } }[] = [],
) {
  const date = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
  return {
    placeId,
    title: `Kajian ${i}`,
    pattern: { kind: "one_off" as const, date },
    timing: { kind: "fixed" as const, time: "19:30" },
    speakers,
  };
}

describe("daily Proposal limit", () => {
  const t = useSeam1();

  it("20 Proposals per day; the 21st is rejected with a clear message, then reopens after 24 hours", async () => {
    const place = await seedPlace(t.db);
    const user = t.user();

    for (let i = 0; i < 20; i++) await user.lecture.propose(nthLecture(place.id, i));
    expect(await user.proposal.quota()).toEqual({
      limit: 20,
      used: 20,
      remaining: 0,
      newAccount: false,
    });

    await expect(user.lecture.propose(nthLecture(place.id, 20))).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Batas 20 Usulan per hari sudah tercapai. Coba lagi besok.",
    });

    // Other Users are not affected.
    await t.user().lecture.propose(nthLecture(place.id, 21));

    t.clock.advance(24 * TIME);
    expect((await user.lecture.propose(nthLecture(place.id, 22))).result).toBe("created");
  });

  it("new Speakers count as Proposals too, and a Proposal over the limit is not partly saved", async () => {
    const place = await seedPlace(t.db);
    const user = t.user();
    for (let i = 0; i < 18; i++) await user.lecture.propose(nthLecture(place.id, i));

    const twoSpeakers = [
      { new: { name: "Fulan", honorific: "Ustadz" } },
      { new: { name: "Fulanah", honorific: "Ustadzah" } },
    ];
    await expect(user.lecture.propose(nthLecture(place.id, 18, twoSpeakers))).rejects.toMatchObject(
      {
        code: "TOO_MANY_REQUESTS",
      },
    );
    expect(await t.anonymous().speaker.search({ q: "fulan" })).toEqual([]);

    await user.lecture.propose(nthLecture(place.id, 18, twoSpeakers.slice(0, 1)));
    expect(await user.proposal.quota()).toMatchObject({ used: 20, remaining: 0 });
  });

  it("accounts younger than 24 hours are limited to 5 Proposals per day", async () => {
    const place = await seedPlace(t.db);
    const newUser = t.user({ createdAt: new Date(t.clock.now().getTime() - 2 * TIME) });

    for (let i = 0; i < 5; i++) await newUser.lecture.propose(nthLecture(place.id, i));
    expect(await newUser.proposal.quota()).toEqual({
      limit: 5,
      used: 5,
      remaining: 0,
      newAccount: true,
    });
    await expect(newUser.lecture.propose(nthLecture(place.id, 5))).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Akun baru dibatasi 5 Usulan per hari. Coba lagi besok.",
    });

    // Once the account is 24 hours old, the limit is 20 (earlier Proposals still count).
    t.clock.advance(22 * TIME);
    expect(await newUser.proposal.quota()).toEqual({
      limit: 20,
      used: 5,
      remaining: 15,
      newAccount: false,
    });
    expect((await newUser.lecture.propose(nthLecture(place.id, 5))).result).toBe("created");
  });

  it("a duplicate answer does not use up the quota", async () => {
    const place = await seedPlace(t.db);
    const user = t.user();
    await t.user().lecture.propose(nthLecture(place.id, 0));

    expect((await user.lecture.propose(nthLecture(place.id, 0))).result).toBe("duplicate");
    expect(await user.proposal.quota()).toMatchObject({ used: 0, remaining: 20 });
  });
});

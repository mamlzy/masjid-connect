import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

const TIME = 60 * 60_000;

/** Usulan Kajian Sekali ke-`i`, tanggalnya berbeda-beda supaya tidak dianggap duplikat. */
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

describe("batas Usulan harian", () => {
  const t = useSeam1();

  it("20 Usulan per hari; yang ke-21 ditolak dengan pesan jelas, lalu dibuka lagi setelah 24 jam", async () => {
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

    // Pengguna lain tidak terpengaruh.
    await t.user().lecture.propose(nthLecture(place.id, 21));

    t.clock.advance(24 * TIME);
    expect((await user.lecture.propose(nthLecture(place.id, 22))).result).toBe("created");
  });

  it("Pemateri baru ikut dihitung sebagai Usulan, dan Usulan yang melampaui batas tidak disimpan sebagian", async () => {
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

  it("akun berumur kurang dari 24 jam dibatasi 5 Usulan per hari", async () => {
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

    // Setelah akun berumur 24 jam, batasnya 20 (Usulan sebelumnya tetap terhitung).
    t.clock.advance(22 * TIME);
    expect(await newUser.proposal.quota()).toEqual({
      limit: 20,
      used: 5,
      remaining: 15,
      newAccount: false,
    });
    expect((await newUser.lecture.propose(nthLecture(place.id, 5))).result).toBe("created");
  });

  it("jawaban duplikat tidak memakai jatah", async () => {
    const place = await seedPlace(t.db);
    const user = t.user();
    await t.user().lecture.propose(nthLecture(place.id, 0));

    expect((await user.lecture.propose(nthLecture(place.id, 0))).result).toBe("duplicate");
    expect(await user.proposal.quota()).toMatchObject({ used: 0, remaining: 20 });
  });
});

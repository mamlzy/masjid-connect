import { describe, expect, it } from "vitest";

import { fakeUser } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedPlace } from "./support/seed.ts";
import { createTestUser } from "./support/test-user.ts";

describe("search.combined: Speakers", () => {
  const t = useSeam1();

  it("finds a Speaker despite a typo in the name", async () => {
    const uah = await seedSpeaker(t.db, { name: "Adi Hidayat", honorific: "Ustadz" });
    await seedSpeaker(t.db, { name: "Khalid Basalamah", honorific: "Ustadz" });

    const result = await t.anonymous().search.combined({ q: "adi hidayt" });

    expect(result.speakers.map((speaker) => speaker.id)).toEqual([uah.id]);
  });

  it("accepts two-letter queries, as sent by the Search tab and admin", async () => {
    const aa = await seedSpeaker(t.db, { name: "Abdullah Gymnastiar", aliases: ["AA"] });

    const result = await t.anonymous().search.combined({ q: "aa" });

    expect(result.speakers.map((speaker) => speaker.id)).toEqual([aa.id]);
  });

  it.each(["UAH", "uah", "adi hidayat", "ustadz adi hidayat"])(
    "finds a Speaker by alias or full name: %s",
    async (q) => {
      const uah = await seedSpeaker(t.db, {
        name: "Adi Hidayat",
        honorific: "Ustadz",
        aliases: ["UAH", "Ustadz Adi Hidayat"],
      });
      await seedSpeaker(t.db, { name: "Abdul Somad", honorific: "Ustadz", aliases: ["UAS"] });

      const result = await t.anonymous().search.combined({ q });

      expect(result.speakers).toEqual([
        expect.objectContaining({
          id: uah.id,
          name: "Adi Hidayat",
          alias: ["UAH", "Ustadz Adi Hidayat"],
        }),
      ]);
    },
  );
});

describe("search.combined: results grouped by kind", () => {
  const t = useSeam1();

  it("returns Places whose name matches", async () => {
    const istiqlal = await seedPlace(t.db, {
      name: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma",
      location: { x: 106.8313, y: -6.1702 },
    });
    await seedPlace(t.db, { name: "Masjid Cut Meutia" });

    const result = await t.anonymous().search.combined({ q: "istiklal" });

    expect(result.places).toEqual([
      {
        id: istiqlal.id,
        kind: "mosque",
        name: "Masjid Istiqlal",
        address: "Jl. Taman Wijaya Kusuma",
        location: { lng: 106.8313, lat: -6.1702 },
        status: "verified",
        distanceMeters: null,
      },
    ]);
    expect(result.speakers).toEqual([]);
    expect(result.lectures).toEqual([]);
  });

  it("returns Lectures whose title, topic or book matches", async () => {
    const istiqlal = await seedPlace(t.db, { name: "Masjid Istiqlal" });
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const riyadhus = await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Kajian Kitab Ba'da Maghrib",
      topic: "Riyadhus Shalihin",
      speakers: [fauzan.id],
    });
    const tafsir = await seedLecture(t.db, { placeId: istiqlal.id, title: "Tafsir Juz 'Amma" });
    await seedLecture(t.db, { placeId: istiqlal.id, title: "Fiqih Shalat" });

    const result = await t.anonymous().search.combined({ q: "riyadus shalihin" });

    expect(result.lectures).toEqual([
      {
        id: riyadhus.id,
        title: "Kajian Kitab Ba'da Maghrib",
        topic: "Riyadhus Shalihin",
        status: "verified",
        place: { id: istiqlal.id, name: "Masjid Istiqlal" },
        speakers: [
          {
            id: fauzan.id,
            name: "Ahmad Fauzan",
            honorific: "Ustadz",
            gender: "male",
            status: "proposed",
          },
        ],
        distanceMeters: null,
      },
    ]);

    const viaTitle = await t.anonymous().search.combined({ q: "tafsir" });
    expect(viaTitle.lectures).toEqual([expect.objectContaining({ id: tafsir.id, speakers: [] })]);
  });
});

describe("search.combined: distance", () => {
  const t = useSeam1();
  const JAKARTA = { lng: 106.8313, lat: -6.1702 };
  const BANDUNG = { lng: 107.6098, lat: -6.9218 };

  /** A Place, Speaker and Lecture with exactly the same names, in one city. */
  async function seedTwins(location: { lng: number; lat: number }) {
    const place = await seedPlace(t.db, {
      name: "Masjid Al-Ikhlas",
      location: { x: location.lng, y: location.lat },
    });
    const speakers = await seedSpeaker(t.db, { name: "Abdullah Hakim" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Kajian Ikhlas",
      speakers: [speakers.id],
    });
    return { place: place.id, speakers: speakers.id, lecture: lecture.id };
  }

  const seedTwoCities = async () => ({
    jakarta: await seedTwins(JAKARTA),
    bandung: await seedTwins(BANDUNG),
  });

  it.each([
    ["Bandung", BANDUNG, "bandung", "jakarta"],
    ["Jakarta", JAKARTA, "jakarta", "bandung"],
  ] as const)("ranks results near the searcher in %s first", async (_, location, near, far) => {
    const id = await seedTwoCities();
    const client = t.anonymous().search;

    const place = await client.combined({ q: "al ikhlas", location });
    const speakers = await client.combined({ q: "abdullah hakim", location });
    const lecture = await client.combined({ q: "kajian ikhlas", location });

    expect(place.places.map((x) => x.id)).toEqual([id[near].place, id[far].place]);
    expect(speakers.speakers.map((x) => x.id)).toEqual([id[near].speakers, id[far].speakers]);
    expect(lecture.lectures.map((x) => x.id)).toEqual([id[near].lecture, id[far].lecture]);
  });

  it("includes the distance to a Place when the searcher's location is known", async () => {
    await seedTwoCities();

    const result = await t.anonymous().search.combined({ q: "al ikhlas", location: JAKARTA });

    // Jakarta–Bandung is about 120 km as the crow flies.
    expect(result.places.map((x) => Math.round((x.distanceMeters ?? -1) / 1000))).toEqual([0, 120]);
  });
});

describe("search.combined: hidden data", () => {
  const t = useSeam1();

  it("hides Rejected Places, Rejected or Discontinued Lectures, and Lectures at Rejected Places", async () => {
    const rejected = await seedPlace(t.db, { name: "Masjid Nurul Huda", status: "rejected" });
    const visible = await seedPlace(t.db, { name: "Masjid Nurul Iman" });
    await seedLecture(t.db, { placeId: rejected.id, title: "Kajian Nurul" });
    await seedLecture(t.db, { placeId: visible.id, title: "Kajian Nurul", status: "rejected" });
    await seedLecture(t.db, { placeId: visible.id, title: "Kajian Nurul", status: "discontinued" });
    const proposal = await seedLecture(t.db, {
      placeId: visible.id,
      title: "Kajian Nurul",
      status: "proposed",
    });

    const result = await t.anonymous().search.combined({ q: "nurul" });

    expect(result.places.map((x) => x.id)).toEqual([visible.id]);
    expect(result.lectures.map((x) => x.id)).toEqual([proposal.id]);
  });

  it("hides Proposals from On Hold accounts", async () => {
    const onHold = fakeUser({ onHold: true });
    const regular = fakeUser();
    await createTestUser(t.db, onHold);
    await createTestUser(t.db, regular);
    const onHoldProposal = { status: "proposed", proposerId: onHold.id } as const;

    const onHoldPlace = await seedPlace(t.db, { name: "Masjid Nurul Falah", ...onHoldProposal });
    const regularPlace = await seedPlace(t.db, {
      name: "Masjid Nurul Fikri",
      status: "proposed",
      proposerId: regular.id,
    });
    await seedLecture(t.db, { placeId: onHoldPlace.id, title: "Kajian Nurul" });
    await seedLecture(t.db, { placeId: regularPlace.id, title: "Kajian Nurul", ...onHoldProposal });
    // Already Verified through other accounts' Confirmations: still shown.
    const verifiedLecture = await seedLecture(t.db, {
      placeId: regularPlace.id,
      title: "Kajian Nurul",
      status: "verified",
      proposerId: onHold.id,
    });
    await seedSpeaker(t.db, { name: "Nurul Hakim", ...onHoldProposal });
    const regularSpeaker = await seedSpeaker(t.db, { name: "Nurul Hakimah", gender: "female" });

    const result = await t.anonymous().search.combined({ q: "nurul" });

    expect(result.places.map((x) => x.id)).toEqual([regularPlace.id]);
    expect(result.lectures.map((x) => x.id)).toEqual([verifiedLecture.id]);
    expect(result.speakers.map((x) => x.id)).toEqual([regularSpeaker.id]);
  });
});

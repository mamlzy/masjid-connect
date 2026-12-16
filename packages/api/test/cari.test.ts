import { describe, expect, it } from "vitest";

import { fakeUser } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedPlace } from "./support/tanam.ts";
import { createTestUser } from "./support/test-user.ts";

describe("cari.gabungan: Pemateri", () => {
  const t = useSeam1();

  it("menemukan Pemateri walau namanya salah ketik", async () => {
    const uah = await seedSpeaker(t.db, { name: "Adi Hidayat", honorific: "Ustadz" });
    await seedSpeaker(t.db, { name: "Khalid Basalamah", honorific: "Ustadz" });

    const result = await t.anonymous().search.combined({ q: "adi hidayt" });

    expect(result.speakers.map((p) => p.id)).toEqual([uah.id]);
  });

  it("menerima kueri dua huruf, seperti yang dikirim tab Cari dan admin", async () => {
    const aa = await seedSpeaker(t.db, { name: "Abdullah Gymnastiar", aliases: ["AA"] });

    const result = await t.anonymous().search.combined({ q: "aa" });

    expect(result.speakers.map((p) => p.id)).toEqual([aa.id]);
  });

  it.each(["UAH", "uah", "adi hidayat", "ustadz adi hidayat"])(
    "menemukan Pemateri lewat alias atau nama lengkap: %s",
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

describe("cari.gabungan: hasil dikelompokkan per jenis", () => {
  const t = useSeam1();

  it("mengembalikan Tempat yang namanya cocok", async () => {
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

  it("mengembalikan Kajian yang judul, tema, atau kitabnya cocok", async () => {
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

describe("cari.gabungan: jarak", () => {
  const t = useSeam1();
  const JAKARTA = { lng: 106.8313, lat: -6.1702 };
  const BANDUNG = { lng: 107.6098, lat: -6.9218 };

  /** Tempat, Pemateri, dan Kajian yang namanya sama persis, di satu kota. */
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
  ] as const)(
    "mendahulukan hasil yang dekat dengan pencari di %s",
    async (_, location, near, far) => {
      const id = await seedTwoCities();
      const client = t.anonymous().search;

      const place = await client.combined({ q: "al ikhlas", location });
      const speakers = await client.combined({ q: "abdullah hakim", location });
      const lecture = await client.combined({ q: "kajian ikhlas", location });

      expect(place.places.map((x) => x.id)).toEqual([id[near].place, id[far].place]);
      expect(speakers.speakers.map((x) => x.id)).toEqual([id[near].speakers, id[far].speakers]);
      expect(lecture.lectures.map((x) => x.id)).toEqual([id[near].lecture, id[far].lecture]);
    },
  );

  it("menyertakan jarak ke Tempat bila lokasi pencari diketahui", async () => {
    await seedTwoCities();

    const result = await t.anonymous().search.combined({ q: "al ikhlas", location: JAKARTA });

    // Jakarta–Bandung sekitar 120 km dalam garis lurus.
    expect(result.places.map((x) => Math.round((x.distanceMeters ?? -1) / 1000))).toEqual([0, 120]);
  });
});

describe("cari.gabungan: data yang disembunyikan", () => {
  const t = useSeam1();

  it("tidak menampilkan Tempat Ditolak, Kajian Ditolak atau Berhenti, dan Kajian di Tempat Ditolak", async () => {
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

  it("tidak menampilkan Usulan milik akun Ditahan", async () => {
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
    // Sudah Terverifikasi lewat Konfirmasi akun lain: tetap tampil.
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

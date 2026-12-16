/**
 * Data contoh yang ditanam oleh `pnpm db:setup`. Modul ini sengaja hanya berisi
 * konstanta (hanya import tipe) supaya web boleh memakainya tanpa ikut mem-bundle Drizzle.
 */
import type { Pattern, LectureTiming } from "@workspace/schedule";

export const SAMPLE_PLACE = {
  id: "6f1c2a8e-3b4d-4e5f-9a1b-2c3d4e5f6a7b",
  kind: "mosque",
  name: "Masjid Istiqlal",
  address: "Jl. Taman Wijaya Kusuma, Pasar Baru, Sawah Besar, Jakarta Pusat",
  location: { x: 106.8313, y: -6.1702 },
  timeZone: "WIB",
  status: "verified",
  osmType: "relation",
  osmId: 9_627_236,
  commonsRef: "Category:Istiqlal Mosque",
} as const;

/**
 * Foto Arsip contoh untuk Masjid Istiqlal (berkas Commons sungguhan), agar tab Foto Arsip
 * terisi tanpa menjalankan `pnpm foto:arsip`.
 */
export const SAMPLE_ARCHIVE_PHOTOS = [
  {
    fileName: "Ablution fountain Istiqlal Mosque Jakarta.jpg",
    pageUrl:
      "https://commons.wikimedia.org/wiki/File:Ablution_fountain_Istiqlal_Mosque_Jakarta.jpg",
    author: "Aisha Tanduk",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    width: 3072,
    height: 4080,
  },
] as const;

/** Tempat contoh tambahan agar Peta punya pin, cluster, dan Usulan saat pengembangan. */
export const SAMPLE_MAP_PLACES = [
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d01",
    kind: "mosque",
    name: "Masjid Cut Meutia",
    address: "Jl. Taman Cut Mutiah No.1, Menteng, Jakarta Pusat",
    location: { x: 106.8317, y: -6.1868 },
    timeZone: "WIB",
    status: "verified",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d02",
    kind: "mosque",
    name: "Masjid Sunda Kelapa",
    address: "Jl. Taman Sunda Kelapa No.16, Menteng, Jakarta Pusat",
    location: { x: 106.8325, y: -6.2008 },
    timeZone: "WIB",
    status: "verified",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d03",
    kind: "building",
    name: "Aula Kajian Gondangdia",
    address: "Dekat Stasiun Gondangdia",
    location: { x: 106.8323, y: -6.1859 },
    timeZone: "WIB",
    status: "proposed",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d04",
    kind: "musalla",
    name: "Musholla Al-Ikhlas Pasar Baru",
    address: null,
    location: { x: 106.8345, y: -6.1665 },
    timeZone: "WIB",
    status: "proposed",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d05",
    kind: "mosque",
    name: "Masjid Agung Al-Azhar",
    address: "Jl. Sisingamangaraja, Kebayoran Baru, Jakarta Selatan",
    location: { x: 106.7993, y: -6.2353 },
    timeZone: "WIB",
    status: "verified",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d06",
    kind: "open_space",
    name: "Lapangan Masjid Diponegoro TMII",
    address: "Taman Mini Indonesia Indah, Jakarta Timur",
    location: { x: 106.8951, y: -6.3024 },
    timeZone: "WIB",
    status: "proposed",
  },
] as const;

/** Fasilitas contoh untuk Masjid Istiqlal. */
export const SAMPLE_FACILITIES = [
  "motorcycle_parking",
  "car_parking",
  "womens_area",
  "air_conditioning",
  "ablution_area",
] as const;

/** Pemateri contoh (fiktif), pria dan wanita, agar placeholder avatar keduanya terlihat. */
export const SAMPLE_SPEAKERS = [
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000001",
    name: "Ahmad Fauzan",
    honorific: "Ustadz",
    gender: "male",
    status: "verified",
    aliases: ["UAF", "Ustadz Fauzan"],
    links: ["https://www.youtube.com/@contoh-ahmad-fauzan"],
  },
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000002",
    name: "Nurul Aini",
    honorific: "Ustadzah",
    gender: "female",
    status: "verified",
  },
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000003",
    name: "Rizal Maulana",
    honorific: "Ustadz",
    gender: "male",
    status: "proposed",
  },
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000004",
    name: "Dimas Pratama",
    honorific: "Ustadz",
    gender: "male",
    status: "verified",
  },
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000005",
    name: "Salma Huda",
    honorific: "Ustadzah",
    gender: "female",
    status: "verified",
  },
] as const;

const [FAUZAN, NURUL, RIZAL, DIMAS, SALMA] = SAMPLE_SPEAKERS.map((p) => p.id) as [
  string,
  string,
  string,
  string,
  string,
];

type SampleLecture = {
  id: string;
  placeId: string;
  kind: "recurring" | "one_off";
  pattern: Pattern;
  timing: LectureTiming;
  title: string;
  topic: string | null;
  audience: "general" | "women" | "men";
  livestreamUrl: string | null;
  notes: string | null;
  status: "proposed" | "verified";
  /** Id Pemateri tetap, urut. */
  speakerIds: string[];
};

/** Kajian contoh (fiktif). */
export const SAMPLE_LECTURES: SampleLecture[] = [
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000001",
    placeId: SAMPLE_PLACE.id,
    kind: "recurring",
    pattern: { kind: "weekly", days: ["monday", "wednesday", "friday"] },
    timing: { kind: "after_prayer", prayer: "maghrib" },
    title: "Tafsir Juz 'Amma",
    topic: "Tafsir Ibnu Katsir",
    audience: "general",
    livestreamUrl: "https://www.youtube.com/@contoh",
    notes: null,
    status: "verified",
    speakerIds: [FAUZAN],
  },
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000002",
    placeId: SAMPLE_PLACE.id,
    kind: "recurring",
    pattern: { kind: "weekly", days: ["tuesday", "thursday"] },
    timing: { kind: "fixed", time: "09:30" },
    title: "Fiqih Muslimah: Thaharah",
    topic: "Matan Abu Syuja'",
    audience: "women",
    livestreamUrl: null,
    notes: "Di ruang serbaguna lantai 2",
    status: "verified",
    speakerIds: [NURUL, SALMA],
  },
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000003",
    placeId: SAMPLE_PLACE.id,
    kind: "recurring",
    pattern: { kind: "weekly", days: ["tuesday", "saturday"] },
    timing: { kind: "after_prayer", prayer: "asr" },
    title: "Tadabbur Surat Al-Kahfi",
    topic: null,
    audience: "general",
    livestreamUrl: null,
    notes: null,
    status: "proposed",
    speakerIds: [RIZAL],
  },
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000004",
    placeId: SAMPLE_PLACE.id,
    kind: "recurring",
    pattern: { kind: "monthly", day: "sunday", weeksOfMonth: [1, 3] },
    timing: { kind: "after_prayer", prayer: "fajr" },
    title: "Kajian Kitab Riyadhus Shalihin",
    topic: "Riyadhus Shalihin",
    audience: "general",
    livestreamUrl: null,
    notes: null,
    status: "verified",
    speakerIds: [DIMAS],
  },
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000005",
    placeId: SAMPLE_MAP_PLACES[0].id,
    kind: "recurring",
    pattern: { kind: "weekly", days: ["thursday"] },
    timing: { kind: "fixed", time: "19:30" },
    title: "Sirah Nabawiyah untuk Pemuda",
    topic: null,
    audience: "general",
    livestreamUrl: null,
    notes: null,
    status: "verified",
    speakerIds: [DIMAS],
  },
];

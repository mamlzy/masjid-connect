/**
 * Indonesian display names for the English enum values (ADR 0007). The UI never shows a
 * raw enum value; it goes through these maps. Constants only (type imports) so web can
 * use them. Day names live in @workspace/schedule (`dayName`).
 */
import type { LectureTiming, Pattern, PrayerName } from "@workspace/schedule";

import type {
  exceptionKind,
  lectureAudience,
  lectureStatus,
  placeFacility,
  placeKind,
  reportReason,
  userTheme,
} from "./schema/index.ts";

type Values<E extends { enumValues: readonly string[] }> = E["enumValues"][number];

export const PLACE_KIND_LABEL = {
  mosque: "Masjid",
  musalla: "Musholla",
  building: "Gedung",
  open_space: "Ruang Terbuka",
} as const satisfies Record<Values<typeof placeKind>, string>;

export const FACILITY_LABEL = {
  motorcycle_parking: "Parkir motor",
  car_parking: "Parkir mobil",
  womens_area: "Area akhwat",
  air_conditioning: "AC",
  ablution_area: "Tempat wudhu",
} as const satisfies Record<Values<typeof placeFacility>, string>;

export const AUDIENCE_LABEL = {
  general: "Umum",
  women: "Khusus muslimah",
  men: "Khusus ikhwan",
} as const satisfies Record<Values<typeof lectureAudience>, string>;

/** Status of Places, Lectures, Speakers, Exceptions and Edit Proposals. */
export const STATUS_LABEL = {
  proposed: "Usulan",
  verified: "Terverifikasi",
  rejected: "Ditolak",
  discontinued: "Berhenti",
  withdrawn: "Ditarik",
} as const satisfies Record<Values<typeof lectureStatus>, string>;

export const EXCEPTION_KIND_LABEL = {
  cancelled: "Libur",
  speaker_changed: "Ganti Pemateri",
  time_changed: "Ganti jam",
} as const satisfies Record<Values<typeof exceptionKind>, string>;

export const REPORT_REASON_LABEL = {
  inappropriate: "Tidak pantas",
  spam: "Spam",
} as const satisfies Record<Values<typeof reportReason>, string>;

export const THEME_LABEL = {
  system: "Sistem",
  light: "Terang",
  dark: "Gelap",
} as const satisfies Record<Values<typeof userTheme>, string>;

export const PRAYER_LABEL = {
  fajr: "Subuh",
  dhuhr: "Dzuhur",
  asr: "Ashar",
  maghrib: "Maghrib",
  isha: "Isya",
} as const satisfies Record<PrayerName, string>;

export const PATTERN_KIND_LABEL = {
  weekly: "Mingguan",
  monthly: "Bulanan",
  one_off: "Sekali",
} as const satisfies Record<Pattern["kind"], string>;

export const TIMING_KIND_LABEL = {
  fixed: "Jam pasti",
  after_prayer: "Ba'da sholat",
} as const satisfies Record<LectureTiming["kind"], string>;

/**
 * Badges and their requirements, in display order. Constants only (no imports) so web can
 * use them. `threshold` = number of Verified contributions needed.
 */
export const BADGES = [
  {
    kind: "first_step",
    name: "Langkah Pertama",
    requirement: "1 Kajian usulanmu Terverifikasi",
    threshold: 1,
  },
  {
    kind: "pathfinder",
    name: "Penunjuk Jalan",
    requirement: "1 Tempat baru usulanmu Terverifikasi",
    threshold: 1,
  },
  {
    kind: "watchful_eye",
    name: "Mata Jamaah",
    requirement: "10 Konfirmasi yang sejalan dengan hasil akhir",
    threshold: 10,
  },
  {
    kind: "scribe",
    name: "Pencatat Majelis",
    requirement: "10 Kajian usulanmu Terverifikasi",
    threshold: 10,
  },
  {
    kind: "photographer",
    name: "Juru Foto",
    requirement: "10 Foto Jamaah yang tidak dihapus",
    threshold: 10,
  },
  {
    kind: "news_keeper",
    name: "Penjaga Kabar",
    requirement: "5 Perubahan catatanmu Terverifikasi",
    threshold: 5,
  },
] as const;

export type BadgeKind = (typeof BADGES)[number]["kind"];

export const BADGE_KINDS = BADGES.map((badge) => badge.kind) as [BadgeKind, ...BadgeKind[]];

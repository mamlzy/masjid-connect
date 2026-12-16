/**
 * Jenis notifikasi push, urut prioritas (yang pertama paling penting) saat batas harian
 * tercapai. Hanya konstanta (tanpa import) supaya web boleh memakainya.
 */
export const NOTIFICATION_KINDS = ["exception", "reminder", "verified", "new_lecture"] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

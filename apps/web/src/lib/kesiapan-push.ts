export type KesiapanPush = "siap" | "pasang_dulu" | "tidak_didukung";

/**
 * Bisakah perangkat ini berlangganan push? Di iPhone/iPad, Web Push hanya ada untuk web
 * yang sudah dipasang ke homescreen (iOS 16.4+), jadi yang belum memasang diberi petunjuk.
 * iPadOS mengaku Macintosh; bedanya, ia punya layar sentuh.
 */
export function kesiapanPush(p: {
  userAgent: string;
  maxTouchPoints: number;
  /** Dibuka sebagai aplikasi terpasang (display-mode standalone). */
  standalone: boolean;
  /** `PushManager` dan `Notification` tersedia. */
  adaPush: boolean;
}): KesiapanPush {
  const ios =
    /iPhone|iPad|iPod/.test(p.userAgent) || (/Macintosh/.test(p.userAgent) && p.maxTouchPoints > 1);
  if (ios && !p.standalone) return "pasang_dulu";
  return p.adaPush ? "siap" : "tidak_didukung";
}

/** {@link kesiapanPush} untuk browser ini. Hanya di klien. */
export function kesiapanPushIni(): KesiapanPush {
  return kesiapanPush({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone:
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true,
    adaPush: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
  });
}

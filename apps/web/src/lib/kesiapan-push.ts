export type PushReadiness = "ready" | "install_first" | "unsupported";

/**
 * Bisakah perangkat ini berlangganan push? Di iPhone/iPad, Web Push hanya ada untuk web
 * yang sudah dipasang ke homescreen (iOS 16.4+), jadi yang belum memasang diberi petunjuk.
 * iPadOS mengaku Macintosh; bedanya, ia punya layar sentuh.
 */
export function pushReadiness(p: {
  userAgent: string;
  maxTouchPoints: number;
  /** Dibuka sebagai aplikasi terpasang (display-mode standalone). */
  standalone: boolean;
  /** `PushManager` dan `Notification` tersedia. */
  hasPush: boolean;
}): PushReadiness {
  const ios =
    /iPhone|iPad|iPod/.test(p.userAgent) || (/Macintosh/.test(p.userAgent) && p.maxTouchPoints > 1);
  if (ios && !p.standalone) return "install_first";
  return p.hasPush ? "ready" : "unsupported";
}

/** {@link pushReadiness} untuk browser ini. Hanya di klien. */
export function thisPushReadiness(): PushReadiness {
  return pushReadiness({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone:
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true,
    hasPush: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
  });
}

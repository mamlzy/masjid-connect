export type PushReadiness = "ready" | "install_first" | "unsupported";

/**
 * Can this device subscribe to push? On iPhone/iPad, Web Push exists only for web apps
 * added to the home screen (iOS 16.4+), so those who haven't get instructions.
 * iPadOS claims to be a Macintosh; the difference is its touch screen.
 */
export function pushReadiness(p: {
  userAgent: string;
  maxTouchPoints: number;
  /** Opened as an installed app (display-mode standalone). */
  standalone: boolean;
  /** `PushManager` and `Notification` are available. */
  hasPush: boolean;
}): PushReadiness {
  const ios =
    /iPhone|iPad|iPod/.test(p.userAgent) || (/Macintosh/.test(p.userAgent) && p.maxTouchPoints > 1);
  if (ios && !p.standalone) return "install_first";
  return p.hasPush ? "ready" : "unsupported";
}

/** {@link pushReadiness} for this browser. Client only. */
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

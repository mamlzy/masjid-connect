import type { PushMessage, PushResult, PushSender, PushTarget } from "@workspace/api";
import { sendNotification, WebPushError } from "web-push";

export interface VapidConfig {
  /** `mailto:` or `https:` URL. Apple rejects localhost subjects. */
  subject: string;
  publicKey: string;
  privateKey: string;
}

/** Web Push over VAPID: straight to the browser's push service, no paid third party. */
export class WebPushSender implements PushSender {
  readonly vapidPublicKey: string;
  readonly #vapid: VapidConfig;

  constructor(vapid: VapidConfig) {
    this.#vapid = vapid;
    this.vapidPublicKey = vapid.publicKey;
  }

  async send(target: PushTarget, message: PushMessage): Promise<PushResult> {
    try {
      await sendNotification(target, JSON.stringify(message), {
        vapidDetails: this.#vapid,
        // Reminders and Exceptions go stale after a few hours; a device offline that long
        // skips them.
        TTL: 12 * 3600,
        urgency: "normal",
        timeout: 10_000,
      });
      return { ok: true };
    } catch (error) {
      // 404/410: the subscription was revoked or expired; don't retry.
      if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
        return { ok: false, expired: true };
      }
      console.warn(`[push] failed to send to ${new URL(target.endpoint).host}`, error);
      return { ok: false, expired: false };
    }
  }
}

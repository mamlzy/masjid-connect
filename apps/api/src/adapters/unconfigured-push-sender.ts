import type { PushSender } from "@workspace/api";

/** Placeholder until Web Push (VAPID) is wired in its own ticket. */
export const unconfiguredPushSender: PushSender = {
  vapidPublicKey: null,
  async send(target) {
    console.warn(`[push] not configured; dropping message to ${target.endpoint}`);
    return { ok: false, expired: false };
  },
};
